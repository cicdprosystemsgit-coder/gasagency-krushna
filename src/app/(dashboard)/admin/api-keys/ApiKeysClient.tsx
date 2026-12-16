"use client";

import { useState, useTransition } from "react";
import { Key, Plus, X, Copy, CheckCircle2, Trash2, Globe, Zap, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { generateApiKey, revokeApiKey, createWebhook, deleteWebhook } from "@/app/actions/api-gateway";

const ALL_SCOPES = [
  "customers:read", "customers:write",
  "deliveries:read", "deliveries:write",
  "inventory:read", "inventory:write",
  "payments:read", "reports:read",
];

const WEBHOOK_EVENTS = [
  "delivery.completed", "delivery.pending",
  "payment.received", "customer.created",
  "inventory.low-stock", "document.expiring",
];

type ApiKey = { id: string; name: string; prefix: string; scopes: string[]; isActive: boolean; lastUsedAt: string | null; expiresAt: string | null; createdAt: string };
type Webhook = { id: string; url: string; events: string[]; isActive: boolean; createdAt: string };

export function ApiKeysClient({ apiKeys: initial, webhooks: initWh }: { apiKeys: ApiKey[]; webhooks: Webhook[] }) {
  const [apiKeys, setApiKeys] = useState<ApiKey[]>(initial);
  const [webhooks, setWebhooks] = useState<Webhook[]>(initWh);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [showWHForm, setShowWHForm] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"keys" | "webhooks">("keys");

  const [keyForm, setKeyForm] = useState({ name: "", scopes: [] as string[], expiresInDays: "" });
  const [whForm, setWhForm] = useState({ url: "", events: [] as string[], secret: "" });
  const [showWHSecret, setShowWHSecret] = useState<string | null>(null);

  const toggleScope = (s: string) => setKeyForm((p) => ({ ...p, scopes: p.scopes.includes(s) ? p.scopes.filter((x) => x !== s) : [...p.scopes, s] }));
  const toggleEvent = (e: string) => setWhForm((p) => ({ ...p, events: p.events.includes(e) ? p.events.filter((x) => x !== e) : [...p.events, e] }));

  const handleGenerateKey = () => {
    if (!keyForm.name.trim()) { setError("Key name is required"); return; }
    if (keyForm.scopes.length === 0) { setError("Select at least one scope"); return; }
    startTransition(async () => {
      const result = await generateApiKey(keyForm.name, keyForm.scopes, keyForm.expiresInDays ? Number(keyForm.expiresInDays) : undefined);
      if ("error" in result) { setError(result.error ?? null); return; }
      const { rawKey, ...apiKey } = result.apiKey as unknown as ApiKey & { rawKey: string };
      setApiKeys((prev) => [apiKey, ...prev]);
      setNewRawKey(rawKey);
      setShowKeyForm(false);
      setKeyForm({ name: "", scopes: [], expiresInDays: "" });
      setError(null);
    });
  };

  const handleRevoke = (id: string) => {
    startTransition(async () => {
      await revokeApiKey(id);
      setApiKeys((prev) => prev.map((k) => k.id === id ? { ...k, isActive: false } : k));
    });
  };

  const handleCreateWebhook = () => {
    if (!whForm.url) { setError("Webhook URL is required"); return; }
    if (whForm.events.length === 0) { setError("Select at least one event"); return; }
    startTransition(async () => {
      const result = await createWebhook(whForm.url, whForm.events);
      if ("error" in result) { setError(result.error ?? null); return; }
      const { secret, ...wh } = result.webhook as unknown as Webhook & { secret: string };
      setWebhooks((prev) => [wh, ...prev]);
      setShowWHSecret(secret);
      setShowWHForm(false);
      setWhForm({ url: "", events: [], secret: "" });
      setError(null);
    });
  };

  const handleDeleteWebhook = (id: string) => {
    startTransition(async () => {
      await deleteWebhook(id);
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
    });
  };

  const copy = (text: string) => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5">
        <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">API Gateway</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Manage API keys and webhook integrations for third-party access</p>
      </div>

      {/* New raw key banner */}
      {newRawKey && (
        <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
          <div className="flex items-start gap-2 mb-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">API key generated — copy it now! It will not be shown again.</p>
          </div>
          <div className="flex items-center gap-2 p-2.5 rounded-md bg-emerald-100/80 dark:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800 font-mono">
            <span className="text-xs flex-1 break-all text-emerald-900 dark:text-emerald-100">{newRawKey}</span>
            <button type="button" onClick={() => copy(newRawKey)} className="text-emerald-700 dark:text-emerald-300 hover:opacity-80">
              {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          <button type="button" onClick={() => setNewRawKey(null)} className="mt-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200">Dismiss</button>
        </div>
      )}

      {/* Webhook secret banner */}
      {showWHSecret && (
        <div className="p-4 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60">
          <p className="text-xs font-semibold mb-2 text-blue-700 dark:text-blue-300">Webhook signing secret — save it now!</p>
          <div className="flex items-center gap-2 p-2.5 rounded-md bg-blue-100/80 dark:bg-blue-900/50 border border-blue-200 dark:border-blue-800 font-mono">
            <span className="text-xs flex-1 break-all text-blue-900 dark:text-blue-100">{showWHSecret}</span>
            <button type="button" onClick={() => copy(showWHSecret)} className="text-blue-700 dark:text-blue-300 hover:opacity-80">
              {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          <button type="button" onClick={() => setShowWHSecret(null)} className="mt-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200">Dismiss</button>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {(["keys", "webhooks"] as const).map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${tab === t ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            {t === "keys" ? `API Keys (${apiKeys.length})` : `Webhooks (${webhooks.length})`}
          </button>
        ))}
      </div>

      {/* API Keys tab */}
      {tab === "keys" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setShowKeyForm(true)} className="btn btn-primary flex items-center gap-1.5 text-xs">
              <Plus className="w-3.5 h-3.5" /> Generate Key
            </button>
          </div>

          {showKeyForm && (
            <div className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">New API Key</p>
                <button type="button" onClick={() => setShowKeyForm(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 sm:p-5">
                <div className="grid sm:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Key Name *</label>
                    <input className="input" value={keyForm.name} onChange={(e) => setKeyForm({ ...keyForm, name: e.target.value })} placeholder="e.g. My Integration" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Expires in (days, blank = never)</label>
                    <input className="input font-mono tabular-nums" type="number" min="1" value={keyForm.expiresInDays} onChange={(e) => setKeyForm({ ...keyForm, expiresInDays: e.target.value })} placeholder="e.g. 365" />
                  </div>
                </div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Scopes *</label>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {ALL_SCOPES.map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => toggleScope(s)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors border ${keyForm.scopes.includes(s) ? "bg-blue-600 text-white border-blue-600" : "bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                {error && <p className="text-xs font-medium mb-3 text-rose-600 dark:text-rose-400">{error}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={handleGenerateKey} disabled={isPending} className="btn btn-primary text-xs">{isPending ? "Generating…" : "Generate"}</button>
                  <button type="button" onClick={() => setShowKeyForm(false)} className="btn btn-secondary text-xs">Cancel</button>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {apiKeys.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  <Key className="w-6 h-6 mx-auto mb-2 text-slate-300 dark:text-slate-600" />No API keys yet
                </div>
              ) : apiKeys.map((k) => (
                <div key={`mob-ak-${k.id}`} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[13px] text-slate-900 dark:text-slate-100">{k.name}</p>
                      <code className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">{k.prefix}…</code>
                    </div>
                    <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${k.isActive ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"}`}>
                      {k.isActive ? "Active" : "Revoked"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">{k.scopes.map((s) => <span key={s} className="inline-flex px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-[10px] font-mono">{s}</span>)}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 pt-1">
                    <span className="font-mono tabular-nums">Used: {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString("en-IN") : "Never"}</span>
                    {k.isActive && <button type="button" onClick={() => handleRevoke(k.id)} className="text-[11px] px-2.5 py-1 rounded-md text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 font-semibold">Revoke</button>}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                  {["Name", "Prefix", "Scopes", "Last Used", "Expires", "Status", ""].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {apiKeys.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                    <Key className="w-6 h-6 mx-auto mb-2 text-slate-300 dark:text-slate-600" />No API keys yet
                  </td></tr>
                ) : apiKeys.map((k) => (
                  <tr key={k.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3"><p className="font-medium text-[13px] text-slate-900 dark:text-slate-100">{k.name}</p></td>
                    <td className="px-4 py-3"><code className="text-xs font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">{k.prefix}…</code></td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{k.scopes.map((s) => <span key={s} className="inline-flex px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-[10px] font-mono">{s}</span>)}</div></td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString("en-IN") : "Never"}</td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{k.expiresAt ? new Date(k.expiresAt).toLocaleDateString("en-IN") : "Never"}</td>
                    <td className="px-4 py-3"><span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${k.isActive ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"}`}>{k.isActive ? "Active" : "Revoked"}</span></td>
                    <td className="px-4 py-3">{k.isActive && <button type="button" onClick={() => handleRevoke(k.id)} className="text-[11px] px-2 py-1 rounded-md font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors">Revoke</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* Webhooks tab */}
      {tab === "webhooks" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setShowWHForm(true)} className="btn btn-primary flex items-center gap-1.5 text-xs">
              <Plus className="w-3.5 h-3.5" /> Add Webhook
            </button>
          </div>

          {showWHForm && (
            <div className="rounded-lg border-t-2 border-t-violet-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">New Webhook</p>
                <button type="button" onClick={() => setShowWHForm(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 sm:p-5">
                <div className="mb-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Endpoint URL *</label>
                  <input className="input font-mono" type="url" value={whForm.url} onChange={(e) => setWhForm({ ...whForm, url: e.target.value })} placeholder="https://your-app.com/webhook" />
                </div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Events to subscribe *</label>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {WEBHOOK_EVENTS.map((ev) => (
                    <button
                      type="button"
                      key={ev}
                      onClick={() => toggleEvent(ev)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors border ${whForm.events.includes(ev) ? "bg-violet-600 text-white border-violet-600" : "bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"}`}
                    >
                      {ev}
                    </button>
                  ))}
                </div>
                {error && <p className="text-xs font-medium mb-3 text-rose-600 dark:text-rose-400">{error}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={handleCreateWebhook} disabled={isPending} className="btn btn-primary text-xs">{isPending ? "Creating…" : "Create Webhook"}</button>
                  <button type="button" onClick={() => setShowWHForm(false)} className="btn btn-secondary text-xs">Cancel</button>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {webhooks.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  <Globe className="w-6 h-6 mx-auto mb-2 text-slate-300 dark:text-slate-600" />No webhooks configured
                </div>
              ) : webhooks.map((w) => (
                <div key={`mob-wh-${w.id}`} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <code className="text-[11px] font-mono text-blue-600 dark:text-blue-400 break-all">{w.url}</code>
                    <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${w.isActive ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"}`}>{w.isActive ? "Active" : "Inactive"}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">{w.events.map((e) => <span key={e} className="inline-flex px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60 text-[10px] font-mono">{e}</span>)}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                    <span className="font-mono tabular-nums">{new Date(w.createdAt).toLocaleDateString("en-IN")}</span>
                    <button type="button" onClick={() => handleDeleteWebhook(w.id)} className="p-1 text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                  {["URL", "Events", "Status", "Created", ""].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {webhooks.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                    <Globe className="w-6 h-6 mx-auto mb-2 text-slate-300 dark:text-slate-600" />No webhooks configured
                  </td></tr>
                ) : webhooks.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3"><code className="text-xs font-mono text-blue-600 dark:text-blue-400">{w.url}</code></td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{w.events.map((e) => <span key={e} className="inline-flex px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60 text-[10px] font-mono">{e}</span>)}</div></td>
                    <td className="px-4 py-3"><span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${w.isActive ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"}`}>{w.isActive ? "Active" : "Inactive"}</span></td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{new Date(w.createdAt).toLocaleDateString("en-IN")}</td>
                    <td className="px-4 py-3"><button type="button" onClick={() => handleDeleteWebhook(w.id)} className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
