"use client";

import { useState, useTransition, useRef } from "react";
import { Upload, FileText, Trash2, Download, AlertTriangle, X, Plus } from "lucide-react";
import { uploadDocument, deleteDocument, getDocumentForDownload } from "@/app/actions/documents";
import { formatDate } from "@/lib/utils";
import { CalendarPicker } from "@/components/ui/CalendarPicker";

type DocMeta = {
  id: string; entityType: string; entityId: string; docType: string;
  fileName: string; mimeType: string; expiryDate: string | null;
  createdAt: string; uploadedBy: { name: string };
};
type Employee = { id: string; name: string; role: string };
type Vehicle = { id: string; vehicleNo: string; vehicleName: string };
const DOC_TYPES = ["AADHAAR", "PAN", "RC", "INSURANCE", "FC", "LICENSE", "OTHER"];
const ENTITY_TYPES = [{ value: "USER", label: "Employee" }, { value: "VEHICLE", label: "Vehicle" }, { value: "AGENCY", label: "Agency" }];

type Props = { docs: DocMeta[]; expiringDocs: DocMeta[]; employees: Employee[]; vehicles: Vehicle[]; role: string };

export function DocumentsPageClient({ docs: initial, expiringDocs, employees, vehicles, role }: Props) {
  const [docs, setDocs] = useState<DocMeta[]>(initial);
  const [showForm, setShowForm] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState("ALL");
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ entityType: "USER", entityId: "", docType: "AADHAAR", expiryDate: "" });
  const [selectedFile, setSelectedFile] = useState<{ name: string; base64: string; mime: string } | null>(null);

  const filteredDocs = filterType === "ALL" ? docs : docs.filter((d) => d.entityType === filterType);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setSelectedFile({ name: file.name, base64: result.split(",")[1] ?? result, mime: file.type });
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = () => {
    if (!selectedFile) { setError("Please select a file"); return; }
    if (!form.entityId && form.entityType !== "AGENCY") { setError("Please select an entity"); return; }
    startTransition(async () => {
      const result = await uploadDocument({
        entityType: form.entityType, entityId: form.entityId || "agency",
        docType: form.docType, fileName: selectedFile.name,
        fileBase64: selectedFile.base64, mimeType: selectedFile.mime,
        expiryDate: form.expiryDate || undefined,
      });
      if ("error" in result && result.error) { setError(result.error); }
      else {
        setDocs((prev) => [{ id: (result as { doc: { id: string } }).doc.id, ...form, fileName: selectedFile.name, mimeType: selectedFile.mime, expiryDate: form.expiryDate || null, createdAt: new Date().toISOString(), uploadedBy: { name: "You" } }, ...prev]);
        setShowForm(false); setSelectedFile(null); setError(null);
        if (fileRef.current) fileRef.current.value = "";
      }
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => { await deleteDocument(id); setDocs((prev) => prev.filter((d) => d.id !== id)); });
  };

  const handleDownload = async (id: string) => {
    const result = await getDocumentForDownload(id);
    if ("error" in result || !result.doc) { alert("Could not download file"); return; }
    const link = document.createElement("a");
    link.href = `data:${result.doc.mimeType};base64,${result.doc.fileBase64}`;
    link.download = result.doc.fileName; link.click();
  };

  const daysUntilExpiry = (d: string | null) => d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86400000) : null;
  const entityOptions = form.entityType === "USER" ? employees.map((e) => ({ value: e.id, label: `${e.name} (${e.role.replace(/_/g, " ")})` })) : vehicles.map((v) => ({ value: v.id, label: `${v.vehicleNo} — ${v.vehicleName}` }));

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Document Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">KYC, vehicle RC, insurance, licences</p>
        </div>
        <button type="button" onClick={() => setShowForm(true)} className="btn btn-primary flex items-center gap-1.5 text-xs"><Plus className="w-3.5 h-3.5" /> Upload</button>
      </div>

      {expiringDocs.length > 0 && (
        <div className="px-4 py-3 rounded-lg flex items-start gap-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          <div>
            <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 font-mono tabular-nums">{expiringDocs.length} document{expiringDocs.length > 1 ? "s" : ""} expiring within 30 days</p>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {expiringDocs.map((d) => { const days = daysUntilExpiry(d.expiryDate)!; return (
                <span key={d.id} className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800">
                  <span className="font-sans">{d.fileName}</span> — {days <= 0 ? "EXPIRED" : `${days}d`}
                </span>
              ); })}
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <div className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Upload Document</p>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X className="w-4 h-4" /></button>
          </div>
          <div className="p-4 sm:p-5">
            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Entity Type</label>
                <select className="input" value={form.entityType} onChange={(e) => setForm({ ...form, entityType: e.target.value, entityId: "" })}>
                  {ENTITY_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              {form.entityType !== "AGENCY" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {form.entityType === "USER" ? "Employee" : "Vehicle"} *
                  </label>
                  <select className="input" value={form.entityId} onChange={(e) => setForm({ ...form, entityId: e.target.value })}>
                    <option value="">Select…</option>
                    {entityOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Document Type</label>
                <select className="input" value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value })}>
                  {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Expiry Date (optional)</label>
                <CalendarPicker
                  value={form.expiryDate}
                  onChange={(d) => setForm({ ...form, expiryDate: d })}
                  allowFuture
                  placeholder="No expiry"
                  className="w-full"
                />
              </div>
            </div>
            <div
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer mb-4 transition-colors ${selectedFile ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40" : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-600"}`}
              onClick={() => fileRef.current?.click()}
            >
              <input ref={fileRef} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileSelect} />
              {selectedFile ? (
                <div className="flex items-center gap-2 justify-center"><FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" /><span className="text-xs font-semibold text-blue-600 dark:text-blue-400">{selectedFile.name}</span></div>
              ) : (
                <><Upload className="w-6 h-6 mx-auto mb-2 text-slate-400 dark:text-slate-500" /><p className="text-xs text-slate-500 dark:text-slate-400">Click to select (PDF, JPG, PNG — max 5 MB)</p></>
              )}
            </div>
            {error && <p className="text-xs font-medium mb-3 text-rose-600 dark:text-rose-400">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={handleUpload} disabled={isPending} className="btn btn-primary text-xs">{isPending ? "Uploading…" : "Upload"}</button>
              <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary text-xs">Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {["ALL", "USER", "VEHICLE", "AGENCY"].map((f) => (
          <button
            type="button"
            key={f}
            onClick={() => setFilterType(f)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${filterType === f ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            {f === "ALL" ? "All" : ENTITY_TYPES.find((t) => t.value === f)?.label ?? f}
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-900 dark:text-white font-mono tabular-nums">{filteredDocs.length} document{filteredDocs.length !== 1 ? "s" : ""}</p>
        </div>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filteredDocs.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">No documents found</div>
          ) : filteredDocs.map((d) => {
            const days = daysUntilExpiry(d.expiryDate);
            const isExpired = days !== null && days <= 0;
            const isWarning = days !== null && days > 0 && days <= 30;
            return (
              <div key={`mob-doc-${d.id}`} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{d.fileName}</span>
                  </div>
                  <span className="inline-flex px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-[11px] font-semibold shrink-0">{d.docType}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{d.entityType} · By {d.uploadedBy.name}</span>
                  {d.expiryDate ? (
                    <span className={`font-medium font-mono tabular-nums ${isExpired ? "text-rose-600 dark:text-rose-400" : isWarning ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                      Exp: {formatDate(new Date(d.expiryDate))}{isWarning ? ` (${days}d)` : isExpired ? " EXPIRED" : ""}
                    </span>
                  ) : <span className="font-mono tabular-nums">{formatDate(new Date(d.createdAt))}</span>}
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <button type="button" onClick={() => handleDownload(d.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium"><Download className="w-3.5 h-3.5" /> Download</button>
                  {role === "ADMIN" && <button type="button" onClick={() => handleDelete(d.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs"><Trash2 className="w-3.5 h-3.5" /></button>}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
              {["File", "Type", "Entity", "Expiry", "Uploaded", "By", ""].map((h) => (
                <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredDocs.length === 0 ? (
              <tr><td colSpan={7} className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">No documents found</td></tr>
            ) : filteredDocs.map((d) => {
              const days = daysUntilExpiry(d.expiryDate);
              const isExpired = days !== null && days <= 0;
              const isWarning = days !== null && days > 0 && days <= 30;
              return (
                <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3"><div className="flex items-center gap-2"><FileText className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" /><span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate max-w-[180px]">{d.fileName}</span></div></td>
                  <td className="px-4 py-3"><span className="inline-flex px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-[11px] font-semibold">{d.docType}</span></td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{d.entityType}</td>
                  <td className="px-4 py-3">{d.expiryDate ? (<span className={`text-xs font-medium font-mono tabular-nums ${isExpired ? "text-rose-600 dark:text-rose-400" : isWarning ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatDate(new Date(d.expiryDate))}{isWarning ? ` (${days}d)` : isExpired ? " EXPIRED" : ""}</span>) : <span className="text-xs text-slate-400 dark:text-slate-500">—</span>}</td>
                  <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(new Date(d.createdAt))}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{d.uploadedBy.name}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => handleDownload(d.id)} className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors" title="Download"><Download className="w-3.5 h-3.5" /></button>
                      {role === "ADMIN" && <button type="button" onClick={() => handleDelete(d.id)} className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
