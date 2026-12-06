import { addressSearchTokens, phoneSearchToken } from "./blind-index";
import { PLATFORM_TENANT } from "./keyring";

/**
 * Search conditions on encrypted columns, through their blind indexes. Combine them in an
 * OR with the plaintext conditions (name, customer code, area route).
 *
 *   phone    numbers ending with the typed digits (4+ digits; the full number works too)
 *   address  addresses containing every typed word (3+ letters, any order)
 */
export async function customerEncryptedSearch(agencyId: string, q: string) {
  const conds: Array<{ phoneIdx: { has: string } } | { addressIdx: { hasEvery: string[] } }> = [];
  const phone = await phoneSearchToken(agencyId, q);
  if (phone) conds.push({ phoneIdx: { has: phone } });
  const words = await addressSearchTokens(agencyId, q);
  if (words) conds.push({ addressIdx: { hasEvery: words } });
  return conds;
}

/** Users by phone (platform-wide index: PIN login does not know the agency yet). */
export async function userPhoneSearch(q: string) {
  const token = await phoneSearchToken(PLATFORM_TENANT, q);
  return token ? [{ phoneIdx: { has: token } }] : [];
}
