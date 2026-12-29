"use client";

import { useState, useTransition, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { formatDate } from "@/lib/utils";
import Link from "next/link";
import { Plus, Users, ToggleLeft, ToggleRight, Pencil, Trash2, AlertTriangle, Eye, FileText, ExternalLink, FolderOpen, ShieldCheck, Tags, X, Loader2 } from "lucide-react";
import { createStaffUser, updateStaffUser, deleteStaffUser, toggleStaffStatus, createCustomRole, getCustomRoles } from "@/app/actions/staff";
import { getEmployeeDocuments, uploadDocument, getDocumentForDownload } from "@/app/actions/documents";
import { StaffForm, EMPTY_FORM, type FormState, type PendingDoc, type StaffUpiAccountOption } from "./StaffForm";
import { adminResetUser2FA } from "@/app/actions/twofa";
import { revealPii } from "@/app/actions/pii";

interface Staff {
  id: string; name: string; email: string; phone: string | null; role: string;
  customRole: string | null; customRoleId: string | null;
  isActive: boolean; createdAt: Date | string;
  twoFactorEnabled?: boolean;
  bankAccountNo: string | null; bankName: string | null; ifscCode: string | null;
  aadhaarNo: string | null; panNo: string | null; photoBase64: string | null;
  salaryProfile?: {
    monthlySalary: number;
    effectiveFrom: Date | string;
    notes: string | null;
  } | null;
  upiAssignments?: {
    upiAccountId: string;
    isPrimary: boolean;
    upiAccount: { id: string; label: string; upiId: string; provider: string; isActive: boolean };
  }[];
}

type EmployeeDoc = {
  id: string; docType: string; fileName: string;
  storageType: string; driveViewUrl?: string | null;
  expiryDate?: string | Date | null; createdAt: string | Date;
  uploadedBy: { name: string };
};

const ROLE_COLORS: Record<string, { bg: string; color: string }> = {
  ADMIN:         { bg: "#DBEAFE", color: "#1D4ED8" },
  MANAGER:       { bg: "#D1FAE5", color: "#065F46" },
  GODOWN_KEEPER: { bg: "#EDE9FE", color: "#5B21B6" },
  CASHIER:       { bg: "#FCE7F3", color: "#9D174D" },
  STAFF:         { bg: "#FEF3C7", color: "#92400E" },
  DELIVERY_BOY:  { bg: "#FEE2E2", color: "#991B1B" },
};
const ROLE_LABEL: Record<string, string> = {
  ADMIN:"Admin", MANAGER:"Manager", GODOWN_KEEPER:"Godown Keeper",
  CASHIER:"Cashier", STAFF:"Staff", DELIVERY_BOY:"Delivery Boy",
};
const AV_COLORS = ["#3B82F6","#8B5CF6","#10B981","#F59E0B","#EF4444","#06B6D4","#EC4899"];
function avColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xFFFFFF;
  return AV_COLORS[Math.abs(h) % AV_COLORS.length];
}


function Avatar({ s }: { s: Staff }) {
  if (s.photoBase64) return (
    <img src={s.photoBase64} alt={s.name}
      className="w-8 h-8 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700 shrink-0" />
  );
  return (
    <div
      className="w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-bold text-white shrink-0"
      style={{ background: avColor(s.name) }}
    >
      {s.name.charAt(0).toUpperCase()}
    </div>
  );
}

export function StaffManagementClient({
  initialStaff,
  upiAccounts = [],
}: {
  initialStaff: Staff[];
  upiAccounts?: StaffUpiAccountOption[];
}) {
  const [staff, setStaff] = useState(initialStaff);
  const [isPending, startTransition] = useTransition();

  const [addOpen,  setAddOpen]  = useState(false);
  const [addForm,  setAddForm]  = useState<FormState>(EMPTY_FORM);
  const [addError, setAddError] = useState("");
  const [addPendingDocs, setAddPendingDocs] = useState<PendingDoc[]>([]);

  const [editOpen,   setEditOpen]   = useState(false);
  const [editTarget, setEditTarget] = useState<Staff | null>(null);
  const [editForm,   setEditForm]   = useState<FormState>(EMPTY_FORM);
  const [editError,  setEditError]  = useState("");
  const [editStep,   setEditStep]   = useState(1); // track current step to gate submission

  const [addStep, setAddStep] = useState(1); // track current step for add modal

  const [viewTarget, setViewTarget] = useState<Staff | null>(null);
  // Level 4 PII arrives masked; an audited reveal fetches the full values (docs/DB_ENCRYPTION_PLAN.md).
  const [revealed, setRevealed] = useState<{ id: string; values: Record<string, string | null> } | null>(null);
  const [revealing, setRevealing] = useState(false);
  async function handleReveal(id: string) {
    const reason = window.prompt("Reason for viewing the full Aadhaar / PAN / bank details (recorded in the audit log):");
    if (!reason) return;
    setRevealing(true);
    const res = await revealPii({ entity: "User", id, reason });
    setRevealing(false);
    if ("error" in res && res.error) { alert(res.error); return; }
    if ("values" in res && res.values) setRevealed({ id, values: res.values });
  }
  const pii = (s: Staff, field: "bankAccountNo" | "ifscCode" | "aadhaarNo" | "panNo") =>
    (revealed?.id === s.id ? revealed.values[field] : s[field]) ?? "—";
  const [viewDocs,   setViewDocs]   = useState<EmployeeDoc[]>([]);
  const [viewDocsLoading, setViewDocsLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Staff | null>(null);
  const [deleteError,  setDeleteError]  = useState("");

  // ── Add Staff Role modal state ──────────────────────────────────────────────
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleBase, setNewRoleBase] = useState<"MANAGER" | "STAFF" | "GODOWN_KEEPER" | "CASHIER" | "DELIVERY_BOY">("STAFF");
  const [roleModalError, setRoleModalError] = useState("");
  const [roleModalPending, setRoleModalPending] = useState(false);
  const [roleModalSuccess, setRoleModalSuccess] = useState("");

  // Load documents when viewing an employee profile
  useEffect(() => {
    if (!viewTarget) { setViewDocs([]); return; }
    setViewDocsLoading(true);
    getEmployeeDocuments(viewTarget.id)
      .then(({ docs }) => setViewDocs(docs as EmployeeDoc[]))
      .catch(() => setViewDocs([]))
      .finally(() => setViewDocsLoading(false));
  }, [viewTarget]);

  // ── form helpers ───────────────────────────────────────────────────────────
  function toFormState(s: Staff): FormState {
    return {
      name: s.name, email: s.email, phone: s.phone ?? "",
      role: s.role, password: "",
      loginPin: "",
      customRole: s.customRole ?? "",
      customRoleId: s.customRoleId ?? "",
      bankAccountNo: s.bankAccountNo ?? "", bankName: s.bankName ?? "",
      ifscCode: s.ifscCode ?? "", aadhaarNo: s.aadhaarNo ?? "",
      panNo: s.panNo ?? "", photoBase64: s.photoBase64 ?? "",
      monthlySalary: s.salaryProfile?.monthlySalary ? String(s.salaryProfile.monthlySalary) : "",
      effectiveFrom: s.salaryProfile?.effectiveFrom ? new Date(s.salaryProfile.effectiveFrom).toISOString().slice(0, 10) : "",
      salaryNotes: s.salaryProfile?.notes ?? "",
      upiAccountIds: (s.upiAssignments ?? [])
        .filter((a) => a.upiAccount.isActive)
        .map((a) => a.upiAccountId),
      primaryUpiAccountId:
        (s.upiAssignments ?? []).find((a) => a.isPrimary && a.upiAccount.isActive)?.upiAccountId ??
        (s.upiAssignments ?? []).find((a) => a.upiAccount.isActive)?.upiAccountId ??
        "",
    };
  }

  function appendForm(fd: FormData, form: FormState) {
    (Object.entries(form) as [string, unknown][]).forEach(([k, v]) => {
      if (k === "upiAccountIds") {
        fd.append("upiAccountIds", JSON.stringify(Array.isArray(v) ? v : []));
      } else {
        fd.append(k, String(v ?? ""));
      }
    });
    fd.append("upiAssignmentSubmitted", "true");
  }

  // ── handlers ───────────────────────────────────────────────────────────────
  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    // Only process submission when user is on the final step (Step 5)
    if (addStep !== 5) return;
    const fd = new FormData(); appendForm(fd, addForm);
    startTransition(async () => {
      const res = await createStaffUser(fd);
      if (res.error) { setAddError(res.error); return; }
      if (res.user) {
        setStaff((p) => [res.user!, ...p]);
        // Upload any queued documents now that we have the employee ID
        if (addPendingDocs.length > 0) {
          for (const doc of addPendingDocs) {
            await uploadDocument({
              entityType:   "USER",
              entityId:     res.user.id,
              docType:      doc.docType,
              fileName:     doc.fileName,
              fileBase64:   doc.base64,
              mimeType:     doc.mimeType,
              expiryDate:   doc.expiryDate,
              employeeName: res.user.name,
            });
          }
        }
        setAddOpen(false);
        setAddForm(EMPTY_FORM);
        setAddPendingDocs([]);
        setAddStep(1);
      }
    });
  }

  function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    // Only process submission when user is on the final step (Step 5)
    if (editStep !== 5) return;
    if (!editTarget) return;
    const fd = new FormData(); fd.append("id", editTarget.id); appendForm(fd, editForm);
    startTransition(async () => {
      const res = await updateStaffUser(fd);
      if (res.error) { setEditError(res.error); return; }
      if (res.user)  { setStaff((p) => p.map((s) => s.id === res.user!.id ? res.user! : s)); setEditOpen(false); setEditStep(1); }
    });
  }

  function handleDelete() {
    if (!deleteTarget) return;
    startTransition(async () => {
      const res = await deleteStaffUser(deleteTarget.id);
      if (!res.success) { setDeleteError(res.error ?? "Failed"); return; }
      setStaff((p) => p.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
    });
  }

  function handleToggle(id: string, current: boolean) {
    startTransition(async () => {
      const res = await toggleStaffStatus(id, !current);
      if (res.success) setStaff((p) => p.map((s) => s.id === id ? { ...s, isActive: !current } : s));
    });
  }

  function handleReset2FA(id: string, name: string) {
    if (!confirm(`Are you sure you want to reset 2-Step Verification for ${name}? Their 2FA will be disabled and they will be able to log in with password only.`)) return;
    startTransition(async () => {
      const res = await adminResetUser2FA(id);
      if (res.error) {
        alert(res.error);
      } else {
        setStaff((p) => p.map((s) => s.id === id ? { ...s, twoFactorEnabled: false } : s));
        alert(res.message);
      }
    });
  }

  async function handlePreview(docId: string, storageType: string, driveViewUrl?: string | null) {
    if (storageType === "GOOGLE_DRIVE" && driveViewUrl) {
      window.open(driveViewUrl, "_blank");
      return;
    }
    try {
      const res = await getDocumentForDownload(docId);
      if (res.error || !res.doc) {
        alert(res.error ?? "Failed to fetch document");
        return;
      }
      if (res.doc.fileBase64) {
        const base64 = res.doc.fileBase64;
        const mimeType = res.doc.mimeType || "application/pdf";
        const raw = window.atob(base64);
        const rawLength = raw.length;
        const uInt8Array = new Uint8Array(new ArrayBuffer(rawLength));
        for (let i = 0; i < rawLength; i++) {
          uInt8Array[i] = raw.charCodeAt(i);
        }
        const blob = new Blob([uInt8Array], { type: mimeType });
        const fileURL = URL.createObjectURL(blob);
        window.open(fileURL, "_blank");
      } else {
        alert("Document content is empty");
      }
    } catch (e) {
      console.error(e);
      alert("Failed to load document preview");
    }
  }

  // ── handleAddRole ───────────────────────────────────────────────────────────
  async function handleAddRole(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newRoleName.trim();
    if (!trimmed) { setRoleModalError("Role name is required"); return; }
    setRoleModalPending(true);
    setRoleModalError("");
    const res = await createCustomRole(trimmed, newRoleBase);
    setRoleModalPending(false);
    if (res.error) { setRoleModalError(res.error); return; }
    setRoleModalSuccess(`"${trimmed}" role created! You can now assign it to staff members and configure its permissions in Security Settings.`);
    setNewRoleName("");
    setNewRoleBase("STAFF");
  }

  function closeRoleModal() {
    setRoleModalOpen(false);
    setRoleModalError("");
    setRoleModalSuccess("");
    setNewRoleName("");
    setNewRoleBase("STAFF");
  }

  // ── render ─────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span className="text-xs font-medium font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
          {staff.length} total · <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{staff.filter((s) => s.isActive).length} active</span>
        </span>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <Link href="/admin/security" className="btn btn-secondary flex items-center justify-center gap-1.5 text-xs h-8 px-2.5 sm:px-3 whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
            <span className="truncate">Roles &amp; Permissions</span>
          </Link>
          <button
            type="button"
            onClick={() => { setRoleModalError(""); setRoleModalSuccess(""); setRoleModalOpen(true); }}
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold h-8 px-2.5 sm:px-3 rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors whitespace-nowrap"
          >
            <Tags className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Add Staff Role</span>
          </button>
          <button type="button" onClick={() => { setAddError(""); setAddForm(EMPTY_FORM); setAddOpen(true); }} className="btn btn-primary col-span-2 sm:col-span-1 justify-center h-8 text-xs whitespace-nowrap">
            <Plus className="w-3.5 h-3.5 shrink-0" /> Add Staff Member
          </button>
        </div>
      </div>

      {/* Table & Cards Container */}
      <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
        {/* MOBILE STACKED CARDS (<768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {staff.length === 0 ? (
            <div className="py-12 text-center">
              <Users className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs text-slate-400 dark:text-slate-500">No staff members yet</p>
            </div>
          ) : (
            staff.map((s) => {
              const rc = ROLE_COLORS[s.role] ?? { bg:"#F4F4F5", color:"#52525B" };
              return (
                <div key={`mob-staff-${s.id}`} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <Avatar s={s} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{s.name}</p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{s.email}</p>
                      </div>
                    </div>
                    <span className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0" style={{ background:rc.bg, color:rc.color }}>
                      {s.customRole || (ROLE_LABEL[s.role] ?? s.role)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-md border border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 uppercase font-bold block">Contact</span>
                      <span className="text-slate-700 dark:text-slate-200 font-mono tabular-nums">{s.phone ?? "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 uppercase font-bold block">Joined</span>
                      <span className="text-slate-700 dark:text-slate-200 font-mono tabular-nums">{formatDate(s.createdAt)}</span>
                    </div>
                    {s.bankName && (
                      <div className="col-span-2 text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="font-bold">Bank:</span> {s.bankName} (<span className="font-mono">{s.bankAccountNo}</span>)
                      </div>
                    )}
                    {s.twoFactorEnabled && (
                      <div className="col-span-2 flex items-center justify-between text-[11px] bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1 rounded">
                        <span className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> 2-Step Verification Active
                        </span>
                        <button
                          type="button"
                          onClick={() => handleReset2FA(s.id, s.name)}
                          disabled={isPending}
                          className="text-[10px] text-rose-600 dark:text-rose-400 font-medium hover:underline cursor-pointer"
                        >
                          Reset 2FA
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => handleToggle(s.id, s.isActive)}
                      disabled={isPending}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[10px] font-semibold cursor-pointer disabled:cursor-not-allowed ${s.isActive ? "border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300" : "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"}`}
                    >
                      {s.isActive ? <><ToggleRight className="w-3.5 h-3.5"/>Active</> : <><ToggleLeft className="w-3.5 h-3.5"/>Inactive</>}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewTarget(s)}
                        title="View Profile"
                        className="btn-action btn-action-success"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEditError(""); setEditStep(1); setEditTarget(s); setEditForm(toFormState(s)); setEditOpen(true); }}
                        title="Edit"
                        className="btn-action btn-action-primary"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {s.role !== "ADMIN" && (
                        <button
                          type="button"
                          onClick={() => { setDeleteError(""); setDeleteTarget(s); }}
                          title="Delete"
                          className="btn-action btn-action-danger"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* DESKTOP TABLE (>=768px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Employee</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Contact</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Role</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">2FA Security</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Bank</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Joined</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Status</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Toggle</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {staff.length === 0 ? (
                <tr><td colSpan={9} className="py-14 text-center">
                  <Users className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs text-slate-400 dark:text-slate-500">No staff members yet</p>
                </td></tr>
              ) : staff.map((s) => {
                const rc = ROLE_COLORS[s.role] ?? { bg:"#F4F4F5", color:"#52525B" };
                return (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    {/* Employee */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar s={s} />
                        <div>
                          <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">{s.name}</p>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">{s.email}</p>
                        </div>
                      </div>
                    </td>
                    {/* Contact */}
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">{s.phone ?? "—"}</td>
                    {/* Role */}
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold" style={{ background:rc.bg, color:rc.color }}>
                        {s.customRole || (ROLE_LABEL[s.role] ?? s.role)}
                      </span>
                    </td>
                    {/* 2FA Security */}
                    <td className="px-4 py-3 text-center">
                      {s.twoFactorEnabled ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                            <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400 mr-1" />
                            Active
                          </span>
                          <button
                            type="button"
                            onClick={() => handleReset2FA(s.id, s.name)}
                            disabled={isPending}
                            title="Reset 2-Step Verification for this user"
                            className="text-[10px] text-rose-600 dark:text-rose-400 hover:underline font-medium ml-1 cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                          Off
                        </span>
                      )}
                    </td>
                    {/* Bank */}
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {s.bankName
                        ? <><p className="font-medium text-slate-800 dark:text-slate-200">{s.bankName}</p><p className="text-slate-400 dark:text-slate-500 font-mono">{s.bankAccountNo}</p></>
                        : "—"}
                    </td>
                    {/* Joined */}
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(s.createdAt)}</td>
                    {/* Status badge */}
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${s.isActive ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"}`}>
                        {s.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {/* Toggle */}
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggle(s.id, s.isActive)}
                        disabled={isPending}
                        title={s.isActive ? "Deactivate" : "Activate"}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer disabled:cursor-not-allowed ${s.isActive ? "border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300" : "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"}`}
                      >
                        {s.isActive ? <><ToggleRight className="w-4 h-4"/>Active</> : <><ToggleLeft className="w-4 h-4"/>Inactive</>}
                      </button>
                    </td>
                    {/* Actions */}
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* View */}
                        <button
                          type="button"
                          onClick={() => setViewTarget(s)}
                          title="View Profile"
                          className="btn-action btn-action-success"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {/* Edit */}
                        <button
                          type="button"
                          onClick={() => { setEditError(""); setEditStep(1); setEditTarget(s); setEditForm(toFormState(s)); setEditOpen(true); }}
                          title="Edit"
                          className="btn-action btn-action-primary"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {/* Delete */}
                        {s.role !== "ADMIN" && (
                          <button
                            type="button"
                            onClick={() => { setDeleteError(""); setDeleteTarget(s); }}
                            title="Delete"
                            className="btn-action btn-action-danger"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── ADD MODAL ───────────────────────────────────────────────────────── */}
      <Modal open={addOpen} onClose={() => { setAddOpen(false); setAddPendingDocs([]); setAddStep(1); }} title="Add Staff Member" size="md">
        <form onSubmit={handleAdd} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}>
          <StaffForm key={addOpen ? "add-active" : "add-inactive"} form={addForm} setForm={setAddForm} error={addError} isPending={isPending}
            onCancel={() => { setAddOpen(false); setAddPendingDocs([]); setAddStep(1); }} submitLabel="Create Account"
            pendingDocs={addPendingDocs} onPendingDocsChange={setAddPendingDocs}
            onStepChange={setAddStep} upiAccounts={upiAccounts} />
        </form>
      </Modal>

      {/* ── EDIT MODAL ──────────────────────────────────────────────────────── */}
      <Modal open={editOpen} onClose={() => { setEditOpen(false); setEditStep(1); }} title={`Edit — ${editTarget?.name ?? ""}`} size="md">
        <form onSubmit={handleEdit} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}>
          <StaffForm key={editOpen ? `edit-${editTarget?.id}` : "edit-inactive"} form={editForm} setForm={setEditForm} error={editError} isPending={isPending}
            onCancel={() => { setEditOpen(false); setEditStep(1); }} submitLabel="Save Changes" isEdit
            employeeId={editTarget?.id} onStepChange={setEditStep} upiAccounts={upiAccounts} />
        </form>
      </Modal>

      {/* ── VIEW PROFILE MODAL ──────────────────────────────────────────────── */}
      <Modal open={!!viewTarget} onClose={() => setViewTarget(null)} title="Employee Profile" size="sm">
        {viewTarget && (
          <div className="space-y-4">
            {/* Photo + name */}
            <div className="flex flex-col items-center gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
              <Avatar s={viewTarget} />
              <p className="text-[15px] font-bold text-slate-900 dark:text-white">{viewTarget.name}</p>
              <span className="inline-flex px-2.5 py-0.5 rounded-md text-[11px] font-semibold"
                style={{ background: ROLE_COLORS[viewTarget.role]?.bg, color: ROLE_COLORS[viewTarget.role]?.color }}>
                {viewTarget.customRole || ROLE_LABEL[viewTarget.role]}
              </span>
            </div>

            {/* Details grid */}
            {([
              ["Email",        viewTarget.email],
              ["Mobile",       viewTarget.phone ?? "—"],
              ["Salary Setup", viewTarget.salaryProfile?.monthlySalary ? `₹${viewTarget.salaryProfile.monthlySalary.toLocaleString()} (eff. ${formatDate(viewTarget.salaryProfile.effectiveFrom)})` : "Not Configured"],
              ["Bank Name",    viewTarget.bankName ?? "—"],
              ["Account No.",  pii(viewTarget, "bankAccountNo")],
              ["IFSC",         pii(viewTarget, "ifscCode")],
              ["Aadhaar No.",  pii(viewTarget, "aadhaarNo")],
              ["PAN No.",      pii(viewTarget, "panNo")],
              ["Joined",       formatDate(viewTarget.createdAt)],
              ["Status",       viewTarget.isActive ? "Active" : "Inactive"],
            ] as [string,string][]).map(([label, val]) => (
              <div key={label} className="flex items-center justify-between text-xs sm:text-[13px] border-b border-slate-100 dark:border-slate-800/70 pb-1.5">
                <span className="text-slate-500 dark:text-slate-400">{label}</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 font-mono tabular-nums">{val}</span>
              </div>
            ))}

            {viewTarget.role === "DELIVERY_BOY" && (
              <div className="pt-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Assigned UPI / Merchant Accounts
                </p>
                {(viewTarget.upiAssignments ?? []).filter((a) => a.upiAccount.isActive).length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500">Uses Agency Default UPI (if enabled)</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {(viewTarget.upiAssignments ?? [])
                      .filter((a) => a.upiAccount.isActive)
                      .map((a) => (
                        <span
                          key={a.upiAccountId}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                            a.isPrimary
                              ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60 font-semibold"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          {a.isPrimary ? "★ " : ""}{a.upiAccount.label} ({a.upiAccount.upiId})
                        </span>
                      ))}
                  </div>
                )}
              </div>
            )}

            {revealed?.id !== viewTarget.id && (viewTarget.aadhaarNo || viewTarget.panNo || viewTarget.bankAccountNo) && (
              <button
                type="button"
                onClick={() => handleReveal(viewTarget.id)}
                disabled={revealing}
                className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors"
              >
                <Eye className="w-3.5 h-3.5" /> {revealing ? "Revealing…" : "Reveal full ID & bank details (audited)"}
              </button>
            )}

            {/* Documents section */}
            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Documents</p>
              </div>
              {viewDocsLoading ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">Loading…</p>
              ) : viewDocs.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">No documents uploaded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {viewDocs.map((d) => (
                    <div key={d.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100">{d.docType}</p>
                          <p className="text-[10px] truncate max-w-[140px] text-slate-400 dark:text-slate-500">{d.fileName}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePreview(d.id, d.storageType, d.driveViewUrl)}
                        className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium transition-colors text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-50 dark:hover:bg-blue-950/60"
                        title="Preview Document"
                      >
                        <Eye className="w-2.5 h-2.5" /> Preview
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ── DELETE CONFIRM MODAL ────────────────────────────────────────────── */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete Employee" size="sm">
        <div className="space-y-4">
          <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">This action cannot be undone</p>
              <p className="text-xs mt-0.5 text-rose-700 dark:text-rose-300">
                If the employee has linked records, the account will be deactivated instead of deleted to preserve data integrity.
              </p>
            </div>
          </div>
          {deleteTarget && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              <Avatar s={deleteTarget} />
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{deleteTarget.name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {deleteTarget.email} · {deleteTarget.customRole || ROLE_LABEL[deleteTarget.role]}
                </p>
              </div>
            </div>
          )}
          {deleteError && (
            <p className="text-xs px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">{deleteError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" className="btn btn-secondary text-xs" onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" disabled={isPending} onClick={handleDelete} className="inline-flex items-center px-3.5 py-2 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors">
              {isPending ? "Deleting…" : "Yes, Delete"}
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Add Staff Role Modal ─────────────────────────────────────────────── */}
      <Modal
        open={roleModalOpen}
        onClose={closeRoleModal}
        title=""
        size="sm"
      >
        <div className="space-y-4">
          {/* Header */}
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/60">
              <Tags className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Create Staff Role</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Define a custom role for your agency
              </p>
            </div>
          </div>

          {roleModalSuccess ? (
            /* Success state */
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 bg-emerald-600">
                  <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">Role Created!</p>
                  <p className="text-xs mt-0.5 leading-relaxed text-emerald-700 dark:text-emerald-300">
                    {roleModalSuccess}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setRoleModalSuccess(""); }}
                  className="btn btn-secondary flex-1 text-xs"
                >
                  Create Another Role
                </button>
                <Link
                  href="/admin/security"
                  onClick={closeRoleModal}
                  className="btn btn-primary flex-1 text-xs text-center flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> Set Permissions
                </Link>
              </div>
            </div>
          ) : (
            /* Form state */
            <form onSubmit={handleAddRole} className="space-y-4">
              {/* Role Name */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Role Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g. Senior Accountant, Field Agent, Supervisor..."
                  className="input w-full text-xs"
                  maxLength={50}
                  autoFocus
                  required
                />
                <p className="text-[11px] font-mono tabular-nums mt-1 text-slate-400 dark:text-slate-500">
                  {newRoleName.length}/50 characters
                </p>
              </div>

              {/* Base Template */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Base Permission Template
                </label>
                <select
                  value={newRoleBase}
                  onChange={(e) => setNewRoleBase(e.target.value as typeof newRoleBase)}
                  className="input w-full text-xs"
                >
                  <option value="MANAGER">Manager — Full operations access</option>
                  <option value="STAFF">Staff — Customer &amp; transactions</option>
                  <option value="CASHIER">Cashier — Billing &amp; receipts</option>
                  <option value="GODOWN_KEEPER">Godown Keeper — Inventory &amp; godown</option>
                  <option value="DELIVERY_BOY">Delivery Boy — Deliveries only</option>
                </select>
                <p className="text-[11px] mt-1 text-slate-400 dark:text-slate-500">
                  This role will inherit these default permissions. You can fine-tune them in Security Settings.
                </p>
              </div>

              {/* Info banner */}
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/60">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-violet-600 dark:text-violet-400" />
                <p className="text-xs leading-relaxed text-violet-800 dark:text-violet-300">
                  After creating, go to <strong>Security → Role Permissions</strong> to configure exactly which modules this role can access.
                </p>
              </div>

              {roleModalError && (
                <p className="text-xs px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
                  {roleModalError}
                </p>
              )}

              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button type="button" className="btn btn-secondary flex-1 text-xs" onClick={closeRoleModal}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={roleModalPending || !newRoleName.trim()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition-colors"
                >
                  {roleModalPending
                    ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating…</>
                    : <><Tags className="w-3.5 h-3.5" /> Create Role</>
                  }
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>
    </div>
  );
}
