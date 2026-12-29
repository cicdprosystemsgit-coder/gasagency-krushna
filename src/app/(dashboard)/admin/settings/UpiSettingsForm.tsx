"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Edit3,
  Plus,
  QrCode,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { UpiQrCode } from "@/components/ui/UpiQrCode";
import { buildUpiPaymentUri, isValidUpiId } from "@/lib/upi";
import { UPI_PROVIDER_OPTIONS } from "@/lib/validation/upi";
import {
  assignDeliveryBoyUpiAccounts,
  createAgencyUpiAccount,
  deleteAgencyUpiAccount,
  updateAgencyUpiAccount,
  updateUpiGlobalPolicy,
} from "@/app/actions/upi-accounts";

export interface UpiAccountItem {
  id: string;
  label: string;
  upiId: string;
  merchantName: string;
  provider: string;
  linkedPersonalAccountId: string | null;
  linkedPersonalAccount: { id: string; name: string; bankName: string | null } | null;
  isDefault: boolean;
  isActive: boolean;
  notes: string | null;
  assignedDriverIds: string[];
}

export interface PersonalBankOption {
  id: string;
  name: string;
  bankName: string | null;
  isAgencyAccount: boolean;
}

export interface DeliveryBoyUpiRow {
  id: string;
  name: string;
  phone: string | null;
  assignedAccountIds: string[];
  primaryAccountId: string | null;
}

interface UpiSettingsFormProps {
  agencyName: string;
  initialEnabled: boolean;
  initialFallbackToDefault: boolean;
  initialUpiAccounts: UpiAccountItem[];
  personalAccounts: PersonalBankOption[];
  deliveryBoys: DeliveryBoyUpiRow[];
}

export function UpiSettingsForm({
  agencyName,
  initialEnabled,
  initialFallbackToDefault,
  initialUpiAccounts,
  personalAccounts,
  deliveryBoys: initialDrivers,
}: UpiSettingsFormProps) {
  const [accounts, setAccounts] = useState<UpiAccountItem[]>(initialUpiAccounts);
  const [drivers, setDrivers] = useState<DeliveryBoyUpiRow[]>(initialDrivers);
  const [upiQrEnabled, setUpiQrEnabled] = useState(initialEnabled);
  const [fallbackToDefault, setFallbackToDefault] = useState(initialFallbackToDefault);
  const [isPending, startTransition] = useTransition();

  // Add/Edit Account modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    label: "",
    upiId: "",
    merchantName: agencyName,
    provider: "PhonePe Business",
    linkedPersonalAccountId: "",
    isDefault: false,
    isActive: true,
    notes: "",
  });

  // Preview QR modal
  const [previewAccount, setPreviewAccount] = useState<UpiAccountItem | null>(null);

  // Driver assignment modal
  const [assignDriver, setAssignDriver] = useState<DeliveryBoyUpiRow | null>(null);
  const [assignIds, setAssignIds] = useState<string[]>([]);
  const [assignPrimaryId, setAssignPrimaryId] = useState<string>("");
  const [assignError, setAssignError] = useState("");

  function openAddModal() {
    setEditingId(null);
    setFormError("");
    setForm({
      label: "",
      upiId: "",
      merchantName: agencyName,
      provider: "PhonePe Business",
      linkedPersonalAccountId: "",
      isDefault: accounts.length === 0,
      isActive: true,
      notes: "",
    });
    setModalOpen(true);
  }

  function openEditModal(acc: UpiAccountItem) {
    setEditingId(acc.id);
    setFormError("");
    setForm({
      label: acc.label,
      upiId: acc.upiId,
      merchantName: acc.merchantName,
      provider: acc.provider || "UPI",
      linkedPersonalAccountId: acc.linkedPersonalAccountId ?? "",
      isDefault: acc.isDefault,
      isActive: acc.isActive,
      notes: acc.notes ?? "",
    });
    setModalOpen(true);
  }

  function handleSavePolicy(nextEnabled: boolean, nextFallback: boolean) {
    setUpiQrEnabled(nextEnabled);
    setFallbackToDefault(nextFallback);
    startTransition(async () => {
      const res = await updateUpiGlobalPolicy({
        upiQrEnabled: nextEnabled,
        upiFallbackToDefault: nextFallback,
      });
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("UPI collection policy updated.");
    });
  }

  function handleSubmitAccount(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    startTransition(async () => {
      if (editingId) {
        const res = await updateAgencyUpiAccount({
          id: editingId,
          label: form.label,
          upiId: form.upiId,
          merchantName: form.merchantName,
          provider: form.provider,
          linkedPersonalAccountId: form.linkedPersonalAccountId || null,
          isDefault: form.isDefault,
          isActive: form.isActive,
          notes: form.notes || null,
        });
        if ("error" in res && res.error) {
          setFormError(res.error);
          return;
        }
        if ("account" in res && res.account) {
          const saved = res.account;
          setAccounts((prev) =>
            prev.map((a) => {
              if (a.id === saved.id) {
                return {
                  ...a,
                  label: saved.label,
                  upiId: saved.upiId,
                  merchantName: saved.merchantName,
                  provider: saved.provider,
                  linkedPersonalAccountId: saved.linkedPersonalAccountId,
                  linkedPersonalAccount: saved.linkedPersonalAccount,
                  isDefault: saved.isDefault,
                  isActive: saved.isActive,
                  notes: saved.notes,
                };
              }
              return saved.isDefault ? { ...a, isDefault: false } : a;
            })
          );
          setModalOpen(false);
          toast.success("UPI account updated!");
        }
      } else {
        const res = await createAgencyUpiAccount({
          label: form.label,
          upiId: form.upiId,
          merchantName: form.merchantName,
          provider: form.provider,
          linkedPersonalAccountId: form.linkedPersonalAccountId || null,
          isDefault: form.isDefault,
          isActive: form.isActive,
          notes: form.notes || null,
        });
        if ("error" in res && res.error) {
          setFormError(res.error);
          return;
        }
        if ("account" in res && res.account) {
          const created = res.account;
          const nextItem: UpiAccountItem = {
            id: created.id,
            label: created.label,
            upiId: created.upiId,
            merchantName: created.merchantName,
            provider: created.provider,
            linkedPersonalAccountId: created.linkedPersonalAccountId,
            linkedPersonalAccount: created.linkedPersonalAccount,
            isDefault: created.isDefault,
            isActive: created.isActive,
            notes: created.notes,
            assignedDriverIds: [],
          };
          setAccounts((prev) => [
            ...(created.isDefault ? prev.map((p) => ({ ...p, isDefault: false })) : prev),
            nextItem,
          ]);
          setModalOpen(false);
          toast.success("UPI / Merchant account added!");
        }
      }
    });
  }

  function handleSetDefault(acc: UpiAccountItem) {
    if (acc.isDefault) return;
    startTransition(async () => {
      const res = await updateAgencyUpiAccount({
        id: acc.id,
        label: acc.label,
        upiId: acc.upiId,
        merchantName: acc.merchantName,
        provider: acc.provider,
        linkedPersonalAccountId: acc.linkedPersonalAccountId,
        isDefault: true,
        isActive: true,
        notes: acc.notes,
      });
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      setAccounts((prev) =>
        prev.map((a) => ({
          ...a,
          isDefault: a.id === acc.id,
          isActive: a.id === acc.id ? true : a.isActive,
        }))
      );
      toast.success(`${acc.label} set as Agency Default UPI.`);
    });
  }

  function handleDeleteAccount(acc: UpiAccountItem) {
    if (!confirm(`Delete "${acc.label}" (${acc.upiId})? Past delivery records will be preserved.`)) return;
    startTransition(async () => {
      const res = await deleteAgencyUpiAccount(acc.id);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
      setDrivers((prev) =>
        prev.map((d) => {
          const nextIds = d.assignedAccountIds.filter((id) => id !== acc.id);
          return {
            ...d,
            assignedAccountIds: nextIds,
            primaryAccountId:
              d.primaryAccountId === acc.id ? (nextIds[0] ?? null) : d.primaryAccountId,
          };
        })
      );
      toast.success("UPI account removed.");
    });
  }

  function openAssignModal(d: DeliveryBoyUpiRow) {
    setAssignDriver(d);
    setAssignIds(d.assignedAccountIds);
    setAssignPrimaryId(d.primaryAccountId ?? d.assignedAccountIds[0] ?? "");
    setAssignError("");
  }

  function toggleAssignAccount(id: string) {
    setAssignIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      if (!next.includes(assignPrimaryId)) {
        setAssignPrimaryId(next[0] ?? "");
      }
      return next;
    });
  }

  function handleSaveAssignments(e: React.FormEvent) {
    e.preventDefault();
    if (!assignDriver) return;
    setAssignError("");
    const primary = assignIds.includes(assignPrimaryId)
      ? assignPrimaryId
      : assignIds[0] ?? null;

    startTransition(async () => {
      const res = await assignDeliveryBoyUpiAccounts({
        userId: assignDriver.id,
        upiAccountIds: assignIds,
        primaryUpiAccountId: primary,
      });
      if ("error" in res && res.error) {
        setAssignError(res.error);
        return;
      }
      setDrivers((prev) =>
        prev.map((d) =>
          d.id === assignDriver.id
            ? { ...d, assignedAccountIds: assignIds, primaryAccountId: primary }
            : d
        )
      );
      setAccounts((prev) =>
        prev.map((a) => {
          const has = assignIds.includes(a.id);
          const filtered = a.assignedDriverIds.filter((id) => id !== assignDriver.id);
          return {
            ...a,
            assignedDriverIds: has ? [...filtered, assignDriver.id] : filtered,
          };
        })
      );
      setAssignDriver(null);
      toast.success(`Updated UPI assignment for ${assignDriver.name}.`);
    });
  }

  const modalPreviewValid = isValidUpiId(form.upiId.trim());
  const modalPreviewUri = modalPreviewValid
    ? buildUpiPaymentUri({
        upiId: form.upiId.trim().toLowerCase(),
        merchantName: (form.merchantName.trim() || agencyName || "Gas Agency").trim(),
        amount: 850,
        txnRef: "PREVIEW850",
        note: form.label.trim() || "Test Preview",
      })
    : null;

  const activeAccounts = accounts.filter((a) => a.isActive);
  const defaultAccount = activeAccounts.find((a) => a.isDefault) ?? activeAccounts[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Header & Global Policy Card */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Agency UPI &amp; Merchant Accounts (0% Fee)
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  Multi-UPI Enabled
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Add multiple UPI / Merchant QR accounts and assign them to specific delivery boys. Payments settle straight to each linked account.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add UPI / Merchant Account
          </button>
        </div>

        {/* Two global switches */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-4">
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Enable Delivery Boy UPI QR Payments
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Allow delivery boys to generate dynamic pre-filled UPI QRs on deliveries.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              disabled={isPending}
              aria-checked={upiQrEnabled}
              onClick={() => handleSavePolicy(!upiQrEnabled, fallbackToDefault)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                upiQrEnabled ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  upiQrEnabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Fallback to Default UPI for Unassigned Drivers
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                If a driver has no specific UPI assigned, use the agency&apos;s Default UPI account.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              disabled={isPending}
              aria-checked={fallbackToDefault}
              onClick={() => handleSavePolicy(upiQrEnabled, !fallbackToDefault)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                fallbackToDefault ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-700"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  fallbackToDefault ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>

        {/* Account Cards */}
        <div className="mt-5">
          {accounts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
              <QrCode className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                No UPI or Merchant accounts added yet
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 mb-3">
                Add one or more Business/Merchant UPI IDs (e.g., per delivery boy or per bank account).
              </p>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add First UPI Account
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {accounts.map((acc) => {
                const assignedCount = drivers.filter((d) => d.assignedAccountIds.includes(acc.id)).length;
                return (
                  <div
                    key={acc.id}
                    className={`rounded-lg border p-4 flex flex-col justify-between gap-3 ${
                      !acc.isActive
                        ? "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 opacity-75"
                        : acc.isDefault
                        ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/10"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {acc.label}
                          </p>
                          <p className="text-[11px] font-mono text-blue-600 dark:text-blue-400 truncate mt-0.5">
                            {acc.upiId}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {acc.isDefault && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                              <Star className="w-2.5 h-2.5 fill-current" /> Default
                            </span>
                          )}
                          {!acc.isActive && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                              Inactive
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 text-[10px]">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                          {acc.provider}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium">
                          {assignedCount} driver{assignedCount === 1 ? "" : "s"}
                        </span>
                        {acc.linkedPersonalAccount && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-medium">
                            <Building2 className="w-2.5 h-2.5" />
                            {acc.linkedPersonalAccount.name}
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Payee: <span className="font-medium text-slate-700 dark:text-slate-200">{acc.merchantName}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setPreviewAccount(acc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <QrCode className="w-3 h-3" /> Test QR
                      </button>
                      {!acc.isDefault && acc.isActive && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSetDefault(acc)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(acc)}
                        className="ml-auto p-1.5 rounded text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                        title="Edit UPI account"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDeleteAccount(acc)}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Delete UPI account"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Delivery Boy -> UPI Account Assignment Matrix */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Delivery Boy UPI Assignments
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Assign one or more UPI / Merchant accounts to each delivery boy. You can also assign them when adding/editing staff.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {drivers.length} active driver{drivers.length === 1 ? "" : "s"}
          </span>
        </div>

        {drivers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 dark:text-slate-500">
            No active delivery boys found. Add delivery boys in Staff Management first.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {drivers.map((d) => {
              const assignedList = d.assignedAccountIds
                .map((id) => accounts.find((a) => a.id === id))
                .filter((a): a is UpiAccountItem => !!a && a.isActive);

              return (
                <div
                  key={d.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {d.name}
                      {d.phone && (
                        <span className="ml-2 font-mono text-[11px] font-normal text-slate-400">
                          {d.phone}
                        </span>
                      )}
                    </p>
                    <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                      {assignedList.length > 0 ? (
                        assignedList.map((a) => {
                          const isPrimary = a.id === d.primaryAccountId || (assignedList.length === 1);
                          return (
                            <span
                              key={a.id}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${
                                isPrimary
                                  ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60 font-semibold"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                              }`}
                            >
                              {isPrimary && <Star className="w-2.5 h-2.5 fill-current" />}
                              {a.label} ({a.upiId})
                            </span>
                          );
                        })
                      ) : fallbackToDefault && defaultAccount ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                          Uses Agency Default: {defaultAccount.label} ({defaultAccount.upiId})
                        </span>
                      ) : (
                        <span className="text-[11px] text-rose-600 dark:text-rose-400">
                          No UPI assigned (QR blocked for this driver)
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={activeAccounts.length === 0}
                    onClick={() => openAssignModal(d)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    Assign UPI
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit UPI Account Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit UPI / Merchant Account" : "Add UPI / Merchant Account"}
        subtitle="Configure a Business or Merchant UPI ID for direct 0% fee collection"
        size="lg"
      >
        <form onSubmit={handleSubmitAccount} className="space-y-4">
          {formError && (
            <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Account Label *
                </label>
                <input
                  type="text"
                  required
                  value={form.label}
                  onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                  placeholder="e.g. Ramesh - Paytm QR or Commercial HDFC"
                  className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  UPI ID (VPA) *
                </label>
                <input
                  type="text"
                  required
                  value={form.upiId}
                  onChange={(e) => setForm((p) => ({ ...p, upiId: e.target.value }))}
                  placeholder="e.g. ramesh.sharmagas@paytm"
                  className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Merchant / Payee Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.merchantName}
                    onChange={(e) => setForm((p) => ({ ...p, merchantName: e.target.value }))}
                    placeholder={agencyName}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Provider / App
                  </label>
                  <select
                    value={form.provider}
                    onChange={(e) => setForm((p) => ({ ...p, provider: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {UPI_PROVIDER_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>

              {personalAccounts.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Linked Bank / Agency Account (Optional)
                  </label>
                  <select
                    value={form.linkedPersonalAccountId}
                    onChange={(e) => setForm((p) => ({ ...p, linkedPersonalAccountId: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">— Not linked —</option>
                    {personalAccounts.map((pa) => (
                      <option key={pa.id} value={pa.id}>
                        {pa.name}{pa.bankName ? ` (${pa.bankName})` : ""}{pa.isAgencyAccount ? " ★ Agency" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isDefault}
                    onChange={(e) => setForm((p) => ({ ...p, isDefault: e.target.checked }))}
                    className="rounded border-slate-300"
                  />
                  Set as Agency Default
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="rounded border-slate-300"
                  />
                  Active
                </label>
              </div>
            </div>

            {/* Live QR Preview */}
            <div className="md:col-span-5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3 flex flex-col items-center justify-center">
              {modalPreviewUri ? (
                <UpiQrCode
                  upiUri={modalPreviewUri}
                  upiId={form.upiId.trim().toLowerCase()}
                  merchantName={form.merchantName.trim() || agencyName}
                  amount={850}
                  txnRef="PREVIEW850"
                  size={145}
                />
              ) : (
                <div className="text-center py-8 px-2">
                  <QrCode className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  <p className="text-[11px] text-slate-500">Enter a valid UPI ID to preview its ₹850 test QR.</p>
                </div>
              )}
            </div>
          </div>

          <div className="p-2.5 rounded-md bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 flex items-start gap-2 text-[11px] text-blue-900 dark:text-blue-200">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              Business / Merchant UPI IDs (PhonePe Business, Paytm for Business, GPay for Business) are recommended over personal UPI IDs.
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
            >
              {isPending ? "Saving..." : editingId ? "Save Changes" : "Add Account"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Test QR Modal */}
      <Modal
        open={!!previewAccount}
        onClose={() => setPreviewAccount(null)}
        title={previewAccount ? `Test QR — ${previewAccount.label}` : "Test QR"}
        subtitle="Sample ₹850.00 QR preview for verifying payee details"
        size="sm"
      >
        {previewAccount && (
          <div className="py-2">
            <UpiQrCode
              upiUri={buildUpiPaymentUri({
                upiId: previewAccount.upiId,
                merchantName: previewAccount.merchantName,
                amount: 850,
                txnRef: "PREVIEW850",
                note: previewAccount.label,
              })}
              upiId={previewAccount.upiId}
              merchantName={previewAccount.merchantName}
              amount={850}
              txnRef="PREVIEW850"
              size={200}
            />
          </div>
        )}
      </Modal>

      {/* Assign Delivery Boy UPI Modal */}
      <Modal
        open={!!assignDriver}
        onClose={() => setAssignDriver(null)}
        title={assignDriver ? `Assign UPI Accounts — ${assignDriver.name}` : "Assign UPI"}
        subtitle="Select which UPI / Merchant account(s) this delivery boy can collect into"
        size="md"
      >
        <form onSubmit={handleSaveAssignments} className="space-y-4">
          {assignError && (
            <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs">
              {assignError}
            </div>
          )}

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {activeAccounts.map((acc) => {
              const checked = assignIds.includes(acc.id);
              const isPrimary = checked && assignPrimaryId === acc.id;
              return (
                <div
                  key={acc.id}
                  className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                    checked
                      ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/30"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAssignAccount(acc.id)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {acc.label}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {acc.upiId} · {acc.provider}
                      </p>
                    </div>
                  </label>

                  {checked && (
                    <button
                      type="button"
                      onClick={() => setAssignPrimaryId(acc.id)}
                      className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer shrink-0 ${
                        isPrimary
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                      }`}
                    >
                      {isPrimary ? "Primary ★" : "Make Primary"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Leave all unchecked to clear assignments ({fallbackToDefault ? "driver will use Agency Default" : "driver will not be able to generate QRs"}).
          </p>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setAssignDriver(null)}
              className="px-4 py-2 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isPending ? "Saving..." : "Save Assignment"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
