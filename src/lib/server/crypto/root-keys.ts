import crypto from "crypto";
import { KMSClient, EncryptCommand, DecryptCommand } from "@aws-sdk/client-kms";
import { readHexKey, readSecret, isProduction } from "../secrets";

/**
 * K0 — root master keys (docs/DB_ENCRYPTION_PLAN.md §5). They only ever wrap and unwrap
 * the small keys below them; they never encrypt data directly.
 *
 *   data     wraps every agency key (K1)
 *   secrets  wraps the Level 5 inner key (separate IAM policy in KMS)
 *   index    wraps blind-index keys
 *
 * Providers (KEY_PROVIDER):
 *   aws-kms  KMS_KEY_DATA_ID / KMS_KEY_SECRETS_ID / KMS_KEY_INDEX_ID (key ARN or alias).
 *            The key material never leaves KMS; every unwrap is logged in CloudTrail.
 *   local    MASTER_KEY_DATA / MASTER_KEY_SECRETS / MASTER_KEY_INDEX — 64 hex each, read from
 *            the environment or, better, MASTER_KEY_*_FILE (Docker secrets). Outside
 *            production a fixed insecure development key is used when unset.
 */
export type RootName = "data" | "secrets" | "index";
type Context = Record<string, string>;

export interface RootKeyProvider {
  readonly name: string;
  /** Identifies the wrapping key, stored in TenantKey.wrappedBy. */
  describe(root: RootName): string;
  wrap(root: RootName, plaintext: Buffer, context: Context): Promise<string>;
  unwrap(root: RootName, wrapped: string, context: Context): Promise<Buffer>;
}

function canonicalContext(context: Context): string {
  return JSON.stringify(Object.keys(context).sort().map((k) => [k, context[k]]));
}

class LocalProvider implements RootKeyProvider {
  readonly name = "local";
  private keys = new Map<RootName, Buffer>();

  private key(root: RootName): Buffer {
    let k = this.keys.get(root);
    if (!k) {
      k = readHexKey(`MASTER_KEY_${root.toUpperCase()}`);
      this.keys.set(root, k);
    }
    return k;
  }

  describe(root: RootName) {
    return `local:${root}`;
  }

  async wrap(root: RootName, plaintext: Buffer, context: Context) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", this.key(root), iv);
    c.setAAD(Buffer.from(canonicalContext(context)));
    const ct = Buffer.concat([c.update(plaintext), c.final()]);
    return "l1:" + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url");
  }

  async unwrap(root: RootName, wrapped: string, context: Context) {
    if (!wrapped.startsWith("l1:")) throw new Error("Not a locally wrapped key");
    const buf = Buffer.from(wrapped.slice(3), "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", this.key(root), buf.subarray(0, 12));
    d.setAAD(Buffer.from(canonicalContext(context)));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  }
}

class KmsProvider implements RootKeyProvider {
  readonly name = "aws-kms";
  // Dedicated KMS credentials (kms:Encrypt/Decrypt on the three root keys only) when set,
  // so the app's S3 photo key never doubles as a key-management credential; otherwise the
  // default AWS chain (instance role / IRSA).
  private client = new KMSClient({
    region: process.env.KMS_REGION || process.env.AWS_REGION || "ap-south-1",
    ...(readSecret("KMS_AWS_ACCESS_KEY_ID") && readSecret("KMS_AWS_SECRET_ACCESS_KEY")
      ? { credentials: { accessKeyId: readSecret("KMS_AWS_ACCESS_KEY_ID")!, secretAccessKey: readSecret("KMS_AWS_SECRET_ACCESS_KEY")! } }
      : {}),
  });

  private keyId(root: RootName): string {
    const id = readSecret(`KMS_KEY_${root.toUpperCase()}_ID`);
    if (!id) throw new Error(`KMS_KEY_${root.toUpperCase()}_ID is not set`);
    return id;
  }

  describe(root: RootName) {
    return `kms:${this.keyId(root)}`;
  }

  async wrap(root: RootName, plaintext: Buffer, context: Context) {
    const out = await this.client.send(
      new EncryptCommand({ KeyId: this.keyId(root), Plaintext: plaintext, EncryptionContext: context }),
    );
    if (!out.CiphertextBlob) throw new Error("KMS Encrypt returned no ciphertext");
    return "k1:" + Buffer.from(out.CiphertextBlob).toString("base64url");
  }

  async unwrap(root: RootName, wrapped: string, context: Context) {
    if (!wrapped.startsWith("k1:")) throw new Error("Not a KMS-wrapped key");
    const out = await this.client.send(
      new DecryptCommand({
        KeyId: this.keyId(root),
        CiphertextBlob: Buffer.from(wrapped.slice(3), "base64url"),
        EncryptionContext: context,
      }),
    );
    if (!out.Plaintext) throw new Error("KMS Decrypt returned no plaintext");
    return Buffer.from(out.Plaintext);
  }
}

let provider: RootKeyProvider | null = null;

export function rootKeyProvider(): RootKeyProvider {
  if (provider) return provider;
  const name = (process.env.KEY_PROVIDER || "local").trim();
  if (name === "aws-kms") provider = new KmsProvider();
  else if (name === "local") provider = new LocalProvider();
  else throw new Error(`Unknown KEY_PROVIDER "${name}" (use aws-kms or local)`);
  return provider;
}

/** Startup check: which root-key settings are missing in production (empty = ready). */
export function missingRootKeyConfig(): string[] {
  if (!isProduction()) return [];
  const name = (process.env.KEY_PROVIDER || "local").trim();
  const roots: RootName[] = ["data", "secrets", "index"];
  const vars = name === "aws-kms"
    ? roots.map((r) => `KMS_KEY_${r.toUpperCase()}_ID`)
    : roots.map((r) => `MASTER_KEY_${r.toUpperCase()}`);
  return vars.filter((v) => !readSecret(v));
}

/** Tests only. */
export function __setRootKeyProvider(p: RootKeyProvider | null) {
  provider = p;
}
