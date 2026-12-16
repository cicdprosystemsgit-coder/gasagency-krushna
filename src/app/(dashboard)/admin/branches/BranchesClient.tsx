"use client";

import { useState, useTransition } from "react";
import { Plus, X, Pencil, Trash2, Building2, MapPin, Phone, User, ArrowRightLeft, CheckCircle2 } from "lucide-react";
import { createBranch, updateBranch, deactivateBranch, transferBranchStock } from "@/app/actions/branches";

type Branch = { id: string; name: string; address: string; city: string; phone: string | null; managerId: string | null; isActive: boolean; createdAt: string };
type Manager = { id: string; name: string; phone: string | null };

type Props = { branches: Branch[]; managers: Manager[]; role: string; products?: { id: string; name: string }[] };

const emptyForm = { name: "", address: "", city: "", phone: "", managerId: "" };
const emptyTransfer = { fromBranchId: "", toBranchId: "", productId: "", qty: "", notes: "" };

export function BranchesClient({ branches: initial, managers, role, products = [] }: Props) {
  const [branches, setBranches] = useState<Branch[]>(initial);
  const [showForm, setShowForm] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [transferForm, setTransferForm] = useState(emptyTransfer);
  const [transferSuccess, setTransferSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSave = () => {
    if (!form.name.trim()) { setError("Branch name is required"); return; }
    if (!form.address.trim()) { setError("Address is required"); return; }
    if (!form.city.trim()) { setError("City is required"); return; }

    startTransition(async () => {
      const data = { ...form, managerId: form.managerId || undefined };
      if (editId) {
        const result = await updateBranch(editId, data);
        if ("error" in result) { setError(result.error ?? null); return; }
        setBranches((prev) => prev.map((b) => b.id === editId ? { ...b, ...form } : b));
      } else {
        const result = await createBranch(data);
        if ("error" in result) { setError(result.error ?? null); return; }
        if ("branch" in result) setBranches((prev) => [...prev, result.branch as unknown as Branch]);
      }
      setShowForm(false); setEditId(null); setForm(emptyForm); setError(null);
    });
  };

  const handleTransfer = () => {
    if (!transferForm.fromBranchId) { setError("Select source branch"); return; }
    if (!transferForm.toBranchId)   { setError("Select destination branch"); return; }
    if (!transferForm.productId)    { setError("Select a product"); return; }
    const qty = parseInt(transferForm.qty);
    if (!qty || qty < 1)            { setError("Enter a valid quantity"); return; }

    startTransition(async () => {
      const result = await transferBranchStock({
        fromBranchId: transferForm.fromBranchId,
        toBranchId:   transferForm.toBranchId,
        productId:    transferForm.productId,
        qty,
        notes: transferForm.notes || undefined,
      });
      if ("error" in result) { setError(result.error ?? null); return; }
      setTransferSuccess(`Transferred ${result.qty} units from ${result.from} to ${result.to}`);
      setTransferForm(emptyTransfer);
      setError(null);
      setTimeout(() => setTransferSuccess(null), 5000);
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => {
      await deactivateBranch(id);
      setBranches((prev) => prev.filter((b) => b.id !== id));
    });
  };

  const startEdit = (b: Branch) => {
    setEditId(b.id);
    setForm({ name: b.name, address: b.address, city: b.city, phone: b.phone ?? "", managerId: b.managerId ?? "" });
    setShowForm(true);
  };

  const managerName = (id: string | null) => managers.find((m) => m.id === id)?.name ?? "—";

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Branch Management</h1>
          <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">Manage multiple distribution points under your agency</p>
        </div>
        <div className="flex items-center gap-2">
          {branches.length >= 2 && (
            <button onClick={() => { setShowTransfer(!showTransfer); setError(null); setTransferSuccess(null); }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer">
              <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer Stock
            </button>
          )}
          {role === "ADMIN" && (
            <button onClick={() => { setShowForm(true); setEditId(null); setForm(emptyForm); }} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add Branch
            </button>
          )}
        </div>
      </div>

      {/* Transfer Stock Panel */}
      {showTransfer && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] overflow-hidden" style={{ borderTopColor: "#2563EB" }}>
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Cross-Branch Stock Transfer</p>
            <button onClick={() => setShowTransfer(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="p-4 sm:p-5">
            {transferSuccess && (
              <div className="flex items-center gap-2 p-3 rounded-md mb-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <p className="text-xs font-medium">{transferSuccess}</p>
              </div>
            )}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">From Branch *</label>
                <select className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={transferForm.fromBranchId} onChange={(e) => setTransferForm({ ...transferForm, fromBranchId: e.target.value })}>
                  <option value="">Select source…</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">To Branch *</label>
                <select className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={transferForm.toBranchId} onChange={(e) => setTransferForm({ ...transferForm, toBranchId: e.target.value })}>
                  <option value="">Select destination…</option>
                  {branches.filter((b) => b.id !== transferForm.fromBranchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">Product *</label>
                <select className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={transferForm.productId} onChange={(e) => setTransferForm({ ...transferForm, productId: e.target.value })}>
                  <option value="">Select product…</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">Quantity *</label>
                <input className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" type="number" min="1" value={transferForm.qty} onChange={(e) => setTransferForm({ ...transferForm, qty: e.target.value })} placeholder="0" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">Notes</label>
                <input className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={transferForm.notes} onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })} placeholder="Optional reason" />
              </div>
            </div>
            {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-3">{error}</p>}
            <button onClick={handleTransfer} disabled={isPending} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
              {isPending ? "Transferring…" : "Transfer Stock"}
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] overflow-hidden" style={{ borderTopColor: "#10B981" }}>
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">{editId ? "Edit Branch" : "New Branch"}</p>
            <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="p-4 sm:p-5">
            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">Branch Name *</label>
                <input className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. North Zone Branch" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">City *</label>
                <input className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="e.g. Mumbai" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">Address *</label>
                <input className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Full address" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">Phone</label>
                <input className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 9876543210" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">Branch Manager</label>
                <select className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={form.managerId} onChange={(e) => setForm({ ...form, managerId: e.target.value })}>
                  <option value="">No manager assigned</option>
                  {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
            </div>
            {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-3">{error}</p>}
            <div className="flex gap-2">
              <button onClick={handleSave} disabled={isPending} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50">{isPending ? "Saving…" : editId ? "Update" : "Create Branch"}</button>
              <button onClick={() => setShowForm(false)} className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {branches.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center">
          <Building2 className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-semibold mb-1 text-slate-900 dark:text-white">No branches yet</p>
          <p className="text-xs mb-4 text-slate-500 dark:text-slate-400">Add branch locations for multi-point distribution</p>
          <button onClick={() => setShowForm(true)} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer">Add First Branch</button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map((b) => (
            <div key={b.id} className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] p-4" style={{ borderTopColor: "#2563EB" }}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md flex items-center justify-center bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/50 text-blue-600 dark:text-blue-400 shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{b.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{b.city}</p>
                  </div>
                </div>
                {role === "ADMIN" && (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => startEdit(b)}
                      title="Edit"
                      className="btn-action btn-action-primary w-7 h-7"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(b.id)}
                      title="Delete"
                      className="btn-action btn-action-danger w-7 h-7"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400 dark:text-slate-500" />
                  {b.address}
                </div>
                {b.phone && (
                  <div className="flex items-center gap-1.5 font-mono tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" /> {b.phone}
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  {managerName(b.managerId)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
