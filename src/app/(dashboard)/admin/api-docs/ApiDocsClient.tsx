"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Copy, CheckCircle2, Key, Globe, BookOpen } from "lucide-react";

type Method = "GET" | "POST" | "PUT" | "DELETE";

interface Endpoint {
  method: Method;
  path: string;
  description: string;
  scope: string;
  params?: { name: string; type: string; required: boolean; desc: string }[];
  response: string;
}

const BASE = process.env.NEXT_PUBLIC_BASE_URL ?? "https://your-domain.com";

const METHOD_COLORS: Record<Method, { bg: string; text: string }> = {
  GET:    { bg: "#DCFCE7", text: "#15803D" },
  POST:   { bg: "#DBEAFE", text: "#1D4ED8" },
  PUT:    { bg: "#FEF9C3", text: "#92400E" },
  DELETE: { bg: "#FEE2E2", text: "#991B1B" },
};

const ENDPOINTS: Endpoint[] = [
  {
    method: "GET",
    path: "/api/v1/customers",
    description: "List all active customers for your agency. Supports pagination and search.",
    scope: "customers:read",
    params: [
      { name: "page",   type: "number",  required: false, desc: "Page number (default: 1)" },
      { name: "limit",  type: "number",  required: false, desc: "Results per page (default: 50, max: 200)" },
      { name: "search", type: "string",  required: false, desc: "Filter by name or phone" },
    ],
    response: `{
  "data": [
    {
      "id": "clxxx...",
      "name": "Ramesh Patel",
      "phone": "+91 9876543210",
      "type": "DOMESTIC",
      "address": "123 Main St",
      "customerCode": "C001",
      "isActive": true,
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "meta": { "total": 142, "page": 1, "limit": 50 }
}`,
  },
  {
    method: "GET",
    path: "/api/v1/deliveries",
    description: "List delivery records. Filter by date range.",
    scope: "deliveries:read",
    params: [
      { name: "from",  type: "string (ISO date)", required: false, desc: "Start date e.g. 2026-01-01" },
      { name: "to",    type: "string (ISO date)", required: false, desc: "End date e.g. 2026-01-31" },
      { name: "page",  type: "number",            required: false, desc: "Page number" },
      { name: "limit", type: "number",            required: false, desc: "Results per page (max: 200)" },
    ],
    response: `{
  "data": [
    {
      "id": "clxxx...",
      "date": "2026-06-09T00:00:00.000Z",
      "customer": { "id": "...", "name": "Ramesh Patel", "phone": "..." },
      "product": { "id": "...", "name": "14.2kg Cylinder" },
      "deliveredQty": 2,
      "returnedQty": 0,
      "cashCollected": 1800,
      "deliveredBy": { "id": "...", "name": "Suresh" }
    }
  ],
  "meta": { "total": 320, "page": 1, "limit": 50 }
}`,
  },
  {
    method: "GET",
    path: "/api/v1/inventory",
    description: "Get current net stock per product, aggregated from all godown movements.",
    scope: "inventory:read",
    params: [],
    response: `{
  "data": [
    {
      "productId": "clxxx...",
      "product": "14.2kg Cylinder",
      "unitCost": 850,
      "saleRate": 950,
      "totalIn": 500,
      "totalOut": 320,
      "netStock": 180
    }
  ],
  "meta": { "total": 3, "timestamp": "2026-06-09T10:00:00.000Z" }
}`,
  },
];

const SCOPES = [
  { scope: "customers:read",    desc: "Read customer list and details" },
  { scope: "customers:write",   desc: "Create or update customers" },
  { scope: "deliveries:read",   desc: "Read delivery records" },
  { scope: "deliveries:write",  desc: "Create delivery records" },
  { scope: "inventory:read",    desc: "Read stock levels" },
  { scope: "inventory:write",   desc: "Update inventory" },
  { scope: "payments:read",     desc: "Read payment receipts and credit ledger" },
  { scope: "reports:read",      desc: "Access analytics and reports" },
];

const WEBHOOK_EVENTS = [
  { event: "delivery.completed",  desc: "Fired when a delivery record is saved" },
  { event: "delivery.pending",    desc: "Fired when a delivery is created with pending status" },
  { event: "payment.received",    desc: "Fired when a payment receipt is recorded" },
  { event: "customer.created",    desc: "Fired when a new customer is added" },
  { event: "inventory.low-stock", desc: "Fired when stock falls below threshold" },
  { event: "document.expiring",   desc: "Fired 7 and 30 days before a document expires" },
];

function MethodBadge({ method }: { method: Method }) {
  const { bg, text } = METHOD_COLORS[method];
  return (
    <span className="text-[11px] font-bold px-2 py-0.5 rounded font-mono" style={{ background: bg, color: text }}>
      {method}
    </span>
  );
}

function EndpointBlock({ ep }: { ep: Endpoint }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] mb-3 overflow-hidden">
      <button type="button" className="w-full flex items-center gap-3 p-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors" onClick={() => setOpen(!open)}>
        <MethodBadge method={ep.method} />
        <code className="text-xs sm:text-[13px] font-mono font-medium flex-1 text-slate-900 dark:text-slate-100 truncate">{ep.path}</code>
        <span className="text-[11px] px-2 py-0.5 rounded-md font-mono bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60 shrink-0">{ep.scope}</span>
        {open ? <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />}
      </button>

      {open && (
        <div className="border-t border-slate-200 dark:border-slate-800">
          <div className="p-4">
            <p className="text-xs sm:text-[13px] mb-4 text-slate-600 dark:text-slate-300">{ep.description}</p>

            {ep.params && ep.params.length > 0 && (
              <div className="mb-4">
                <p className="text-xs font-semibold mb-2 text-slate-900 dark:text-white">Query Parameters</p>
                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                        <th className="text-left px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Name</th>
                        <th className="text-left px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Type</th>
                        <th className="text-left px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Required</th>
                        <th className="text-left px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ep.params.map((p) => (
                        <tr key={p.name}>
                          <td className="px-3 py-2"><code className="font-mono text-blue-600 dark:text-blue-400">{p.name}</code></td>
                          <td className="px-3 py-2 font-mono text-slate-500 dark:text-slate-400">{p.type}</td>
                          <td className="px-3 py-2">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${p.required ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"}`}>
                              {p.required ? "required" : "optional"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{p.desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Response (200 OK)</p>
                <button type="button" onClick={() => copy(ep.response)} className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200">
                  {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />} Copy
                </button>
              </div>
              <pre className="rounded-lg p-3 text-xs font-mono overflow-x-auto bg-slate-900 dark:bg-slate-950 text-slate-200 border border-slate-800">
                {ep.response}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ApiDocsClient() {
  const [tab, setTab] = useState<"endpoints" | "auth" | "scopes" | "webhooks">("endpoints");
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const curlExample = `curl -X GET "${BASE}/api/v1/customers?page=1&limit=50" \\
  -H "Authorization: Bearer gak_your_api_key_here" \\
  -H "Content-Type: application/json"`;

  const webhookVerifyExample = `const crypto = require("crypto");

function verifyWebhook(rawBody, signature, secret) {
  const expected = "sha256=" + crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  );
}`;

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-md flex items-center justify-center bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 shrink-0">
          <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        </div>
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">API Documentation</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">REST API for third-party integrations — base URL: <code className="font-mono text-xs text-slate-700 dark:text-slate-300">{BASE}/api/v1</code></p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {(["endpoints", "auth", "scopes", "webhooks"] as const).map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors capitalize ${tab === t ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Endpoints */}
      {tab === "endpoints" && (
        <div>
          {ENDPOINTS.map((ep) => <EndpointBlock key={ep.path} ep={ep} />)}
        </div>
      )}

      {/* Authentication */}
      {tab === "auth" && (
        <div className="space-y-4">
          <div className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
            <div className="flex items-center gap-2 mb-3">
              <Key className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Bearer Token Authentication</p>
            </div>
            <p className="text-xs sm:text-[13px] mb-4 text-slate-600 dark:text-slate-300">
              All API requests must include your API key as a Bearer token in the <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">Authorization</code> header.
              Generate API keys from <strong>Admin → API Gateway</strong>.
            </p>
            <div className="flex items-start justify-between gap-2 p-3 rounded-lg bg-slate-900 dark:bg-slate-950 border border-slate-800">
              <pre className="text-xs font-mono text-slate-200 flex-1 overflow-x-auto">{curlExample}</pre>
              <button type="button" onClick={() => copy(curlExample, "curl")} className="shrink-0 mt-0.5 text-slate-400 hover:text-slate-200">
                {copied === "curl" ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
            <p className="text-sm font-semibold mb-3 text-slate-900 dark:text-white">Error Responses</p>
            <div className="space-y-2">
              {[
                { code: "401 Unauthorized", msg: "Missing or invalid API key" },
                { code: "403 Forbidden",    msg: "API key lacks the required scope" },
                { code: "429 Too Many Requests", msg: "Rate limit exceeded" },
                { code: "500 Internal Server Error", msg: "Server-side error" },
              ].map(({ code, msg }) => (
                <div key={code} className="flex items-center gap-3 text-xs sm:text-[13px]">
                  <code className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 shrink-0">{code}</code>
                  <span className="text-slate-600 dark:text-slate-300">{msg}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Scopes */}
      {tab === "scopes" && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          {/* Mobile Vertical Cards (< 768px) */}
          <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {SCOPES.map(({ scope, desc }) => (
              <div key={`mob-sc-${scope}`} className="p-3.5 space-y-1 text-xs">
                <code className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60 inline-block">{scope}</code>
                <p className="text-slate-600 dark:text-slate-300">{desc}</p>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Scope</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {SCOPES.map(({ scope, desc }) => (
                <tr key={scope} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3"><code className="font-mono text-xs px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60">{scope}</code></td>
                  <td className="px-4 py-3 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300">{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Webhooks */}
      {tab === "webhooks" && (
        <div className="space-y-4">
          <div className="rounded-lg border-t-2 border-t-violet-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
            <div className="flex items-center gap-2 mb-3">
              <Globe className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Webhook Events</p>
            </div>
            <p className="text-xs sm:text-[13px] mb-4 text-slate-600 dark:text-slate-300">
              GasAgency sends a signed <code className="font-mono text-xs px-1 rounded bg-slate-100 dark:bg-slate-800">POST</code> request to your endpoint when events occur.
              Verify the signature using the <code className="font-mono text-xs px-1 rounded bg-slate-100 dark:bg-slate-800">X-GasAgency-Signature</code> header.
            </p>
            <div className="space-y-2">
              {WEBHOOK_EVENTS.map(({ event, desc }) => (
                <div key={event} className="flex items-center gap-3 p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <code className="font-mono text-xs text-violet-600 dark:text-violet-400 shrink-0">{event}</code>
                  <span className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300">{desc}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
            <p className="text-sm font-semibold mb-2 text-slate-900 dark:text-white">Signature Verification</p>
            <p className="text-xs sm:text-[13px] mb-3 text-slate-600 dark:text-slate-300">Each webhook carries a <code className="font-mono text-xs px-1 rounded bg-slate-100 dark:bg-slate-800">X-GasAgency-Signature: sha256=...</code> header. Verify it to prevent spoofing:</p>
            <div className="flex items-start justify-between gap-2 p-3 rounded-lg bg-slate-900 dark:bg-slate-950 border border-slate-800">
              <pre className="text-xs font-mono text-slate-200 flex-1 overflow-x-auto">{webhookVerifyExample}</pre>
              <button type="button" onClick={() => copy(webhookVerifyExample, "wh")} className="shrink-0 mt-0.5 text-slate-400 hover:text-slate-200">
                {copied === "wh" ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
