"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { SelectWithAdd, type SelectOption } from "@/components/ui/SelectWithAdd";
import { formatCurrency, formatDate, getDaysUntilRenewal, getRenewalStatus } from "@/lib/utils";
import { Plus, AlertTriangle, Car, Building2, Wallet, Trash2 } from "lucide-react";
import { createExpense, createAsset, deleteAsset } from "@/app/actions/expenses";
import { ExpenseSchema } from "@/lib/validation/expenses";
import { firstError } from "@/lib/validation/common";
import { AddExpenseModal } from "@/components/expenses/AddExpenseModal";
import { ExpenseCategoriesClient } from "../expense-categories/ExpenseCategoriesClient";
import type { VehicleAgencyAsset } from "@/generated/prisma";
import { cn } from "@/lib/utils";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

interface Expense {
  id: string;
  date: Date | string;
  description: string;
  amount: number;
  category: string;
  addedBy: { name: string };
}

interface ExpensesClientProps {
  initialExpenses: Expense[];
  initialAssets: VehicleAgencyAsset[];
  canEdit: boolean;
  userId: string;
  user?: { name: string; email?: string; role: string };
  categories?: any[];
  budgetData?: any[];
  uncategorizedSpend?: number;
}

const TABS = ["Expenses Ledger", "Expense Categories & Budgets", "Vehicle & Agency"] as const;

const EXPENSE_CATEGORY_OPTIONS: SelectOption[] = [
  { value: "GENERAL",     label: "General" },
  { value: "FUEL",        label: "Fuel" },
  { value: "MAINTENANCE", label: "Maintenance" },
  { value: "OFFICE",      label: "Office" },
  { value: "OTHER",       label: "Other" },
];

export function ExpensesClient({
  initialExpenses,
  initialAssets,
  canEdit,
  userId,
  user,
  categories,
  budgetData = [],
  uncategorizedSpend = 0,
}: ExpensesClientProps) {
  const [activeTab, setActiveTab] = useState<typeof TABS[number]>("Expenses Ledger");
  const { filterStringTabs, resolveActive, noTabsPermitted } = useTabAccess("expenses");
  const visibleTabs = filterStringTabs(TABS);
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, TABS);
  useEffect(() => {
    if (!noTabsPermitted && effectiveTab && effectiveTab !== activeTab) {
      setActiveTab(effectiveTab);
    }
  }, [noTabsPermitted, effectiveTab, activeTab]);
  const [expenses, setExpenses] = useState(initialExpenses);
  const router = useRouter();
  const [assets, setAssets] = useState(initialAssets);
  const [expenseModal, setExpenseModal] = useState(false);
  const [assetModal, setAssetModal] = useState(false);
  const [isPending, startTransition] = useTransition();
  const confirm = useConfirm();
  const [error, setError] = useState("");
  const [categoryOptions, setCategoryOptions] = useState<SelectOption[]>(EXPENSE_CATEGORY_OPTIONS);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  
  const filteredExpenses = expenses.filter((e) => {
    const eDate = new Date(e.date);
    eDate.setHours(0, 0, 0, 0);
    if (dateFrom && eDate < new Date(`${dateFrom}T00:00:00`)) return false;
    if (dateTo && eDate > new Date(`${dateTo}T00:00:00`)) return false;
    return true;
  });

  const [expenseForm, setExpenseForm] = useState({ description: "", amount: "", category: "GENERAL" });
  const [assetForm, setAssetForm] = useState({
    assetType: "VEHICLE",
    name: "",
    registrationDate: "",
    lastRenewalDate: "",
    nextRenewalDate: "",
    price: "",
    comment: "",
  });

  function handleExpense(e: React.FormEvent) {
    e.preventDefault();
    const parsed = ExpenseSchema.safeParse(expenseForm);
    if (!parsed.success) { setError(firstError(parsed.error)); return; }
    const fd = new FormData();
    Object.entries(expenseForm).forEach(([k, v]) => fd.append(k, v));
    fd.append("addedById", userId);
    startTransition(async () => {
      const result = await createExpense(fd);
      if (result.error) { setError(result.error); return; }
      if (result.expense) {
        setExpenses((prev) => [result.expense!, ...prev]);
        setExpenseModal(false);
        setExpenseForm({ description: "", amount: "", category: "GENERAL" });
      }
    });
  }

  function handleAsset(e: React.FormEvent) {
    e.preventDefault();
    if (!assetForm.name.trim()) { setError("Asset name required"); return; }
    if (!assetForm.registrationDate) { setError("Registration date required"); return; }
    const fd = new FormData();
    Object.entries(assetForm).forEach(([k, v]) => fd.append(k, v));
    startTransition(async () => {
      const result = await createAsset(fd);
      if (result.error) { setError(result.error); return; }
      if (result.asset) {
        setAssets((prev) => [result.asset!, ...prev]);
        setAssetModal(false);
      }
    });
  }

  async function handleDeleteAsset(id: string) {
    const ok = await confirm({
      title: "Remove Asset",
      message: "Are you sure you want to remove this asset?",
      confirmText: "Remove Asset",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteAsset(id);
      if (result.success) setAssets((prev) => prev.filter((a) => a.id !== id));
    });
  }

  const renewalStatusColor = {
    expired: "bg-red-100 border-red-300 text-red-800",
    urgent: "bg-orange-100 border-orange-300 text-orange-800",
    warning: "bg-yellow-100 border-yellow-300 text-yellow-800",
    ok: "bg-green-100 border-green-300 text-green-800",
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Tabs */}
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Expenses & Vehicle Costs" />
      ) : (
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {visibleTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={cn(
              "px-4 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer",
              effectiveTab === tab
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            )}
          >
            {tab}
          </button>
        ))}
      </div>
      )}

      {!noTabsPermitted && activeTab === "Expenses Ledger" && (
        <>
          <div className="flex justify-between items-center flex-wrap gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{filteredExpenses.length} expense records</span>
              <span className="font-bold font-mono tabular-nums text-sm text-slate-900 dark:text-white">
                Total: {formatCurrency(filteredExpenses.reduce((a, e) => a + e.amount, 0))}
              </span>
              <DateRangePicker dateFrom={dateFrom} dateTo={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <ExportActions
                onExportPDF={async () => {
                  const agency = await getClientAgencyHeader();
                  const period = dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Dates";
                  const totalExp = filteredExpenses.reduce((a, e) => a + e.amount, 0);
                  await buildPdfReport({
                    agencyName: agency.name,
                    agencySubtitle: agency.subtitle,
                    title: "Operating Expenses Ledger",
                    subtitle: `Period: ${period}`,
                    filename: `Expenses_${new Date().toISOString().slice(0, 10)}.pdf`,
                    orientation: "portrait",
                    kpis: [
                      { label: "Expense Entries", value: pdfInt(filteredExpenses.length), tone: "info" },
                      { label: "Total Expenses", value: pdfCurrency(totalExp), tone: "negative" },
                    ],
                    sections: [
                      {
                        kind: "table",
                        head: [["Date", "Description", "Category", "Added By", "Amount"]],
                        body: filteredExpenses.map((e) => [
                          formatDate(e.date),
                          e.description,
                          e.category,
                          e.addedBy.name,
                          pdfCurrency(e.amount),
                        ]),
                        foot: [["TOTAL", `${pdfInt(filteredExpenses.length)} entries`, "", "", pdfCurrency(totalExp)]],
                        columnStyles: { 4: { halign: "right", fontStyle: "bold" } },
                      },
                    ],
                    signatures: ["Accountant", "Manager Approval"],
                  });
                }}
                onExportExcel={async () => {
                  const period = dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Dates";
                  await exportSheetsToExcel(`Expenses_${new Date().toISOString().slice(0, 10)}.xlsx`, [
                    {
                      name: "Expenses",
                      title: "Operating Expenses Ledger",
                      subtitle: `Period: ${period}`,
                      orientation: "landscape",
                      columns: [
                        { header: "Date", key: "date", type: "date" },
                        { header: "Description", key: "description", type: "text", wrap: true, width: 34 },
                        { header: "Category", key: "category", type: "text" },
                        { header: "Added By", key: "addedBy", type: "text" },
                        { header: "Amount", key: "amount", type: "currency", sumTotal: true },
                      ],
                      rows: filteredExpenses.map((e) => ({
                        date: formatDate(e.date),
                        description: e.description,
                        category: e.category,
                        addedBy: e.addedBy.name,
                        amount: e.amount,
                      })),
                    },
                  ]);
                }}
                disabled={filteredExpenses.length === 0}
              />
              {canEdit && (
                <button
                  type="button"
                  onClick={() => { setError(""); setExpenseModal(true); }}
                  className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Expense
                </button>
              )}
            </div>
          </div>
          <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            {/* MOBILE STACKED CARDS (<768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredExpenses.length === 0 ? (
                <div className="px-4 py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
                  No expense records found for this range
                </div>
              ) : (
                filteredExpenses.map((e) => (
                  <div key={`mob-exp-${e.id}`} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100 text-xs">{e.description}</p>
                        <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md inline-block mt-1">
                          {e.category}
                        </span>
                      </div>
                      <span className="font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 text-xs">{formatCurrency(e.amount)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <span className="font-mono tabular-nums">{formatDate(e.date)}</span>
                      <span>By: {e.addedBy.name}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* DESKTOP TABLE (>=768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                    <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Date</th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Description</th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Category</th>
                    <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Amount</th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Added By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredExpenses.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-14 text-center text-slate-400 dark:text-slate-500">No expense records found for this range</td></tr>
                  ) : filteredExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(e.date)}</td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{e.description}</td>
                      <td className="px-4 py-3"><span className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md">{e.category}</span></td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">{formatCurrency(e.amount)}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 text-xs">{e.addedBy.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {!noTabsPermitted && effectiveTab === "Expense Categories & Budgets" && (
        <ExpenseCategoriesClient
          budgetData={budgetData}
          uncategorizedSpend={uncategorizedSpend}
          categories={categories || []}
          expenses={expenses as any}
        />
      )}

      {!noTabsPermitted && effectiveTab === "Vehicle & Agency" && (
        <>
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Vehicle &amp; Agency Assets — Renewal Tracker</h3>
            {canEdit && (
              <button
                type="button"
                onClick={() => { setError(""); setAssetModal(true); }}
                className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Asset
              </button>
            )}
          </div>

          <div className="grid gap-3">
            {assets.length === 0 ? (
              <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-14 text-center text-slate-400 dark:text-slate-500">
                <Car className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-xs">No assets added yet</p>
              </div>
            ) : (
              assets.map((asset) => {
                const daysLeft = asset.nextRenewalDate ? getDaysUntilRenewal(asset.nextRenewalDate) : null;
                const status = daysLeft !== null ? getRenewalStatus(daysLeft) : "ok";
                return (
                  <div key={asset.id} className={cn("rounded-lg border p-4 flex items-start justify-between gap-4 bg-white dark:bg-[#0F172A]", daysLeft !== null && daysLeft <= 30 ? renewalStatusColor[status] : "border-slate-200 dark:border-slate-800")}>
                    <div className="flex items-start gap-3.5">
                      <div className={cn("w-10 h-10 rounded-md flex items-center justify-center text-white shrink-0", asset.assetType === "VEHICLE" ? "bg-blue-600" : "bg-violet-600")}>
                        {asset.assetType === "VEHICLE" ? <Car className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-semibold text-sm text-slate-900 dark:text-white">{asset.name}</h4>
                          <span className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md font-medium">{asset.assetType}</span>
                          {daysLeft !== null && daysLeft <= 30 && (
                            <div className="flex items-center gap-1 text-xs font-mono font-bold text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {daysLeft < 0 ? "EXPIRED" : `${daysLeft}d left`}
                            </div>
                          )}
                        </div>
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                          <div><span className="font-sans text-slate-400 dark:text-slate-500">Reg. Date:</span> {formatDate(asset.registrationDate)}</div>
                          {asset.lastRenewalDate && <div><span className="font-sans text-slate-400 dark:text-slate-500">Last Renewal:</span> {formatDate(asset.lastRenewalDate)}</div>}
                          {asset.nextRenewalDate && <div><span className="font-sans text-slate-400 dark:text-slate-500">Next Renewal:</span> <strong>{formatDate(asset.nextRenewalDate)}</strong></div>}
                          <div><span className="font-sans text-slate-400 dark:text-slate-500">Value:</span> {formatCurrency(asset.price)}</div>
                          {asset.comment && <div className="sm:col-span-2 font-sans"><span className="text-slate-400 dark:text-slate-500">Note:</span> {asset.comment}</div>}
                        </div>
                      </div>
                    </div>
                    {canEdit && (
                      <button type="button" onClick={() => handleDeleteAsset(asset.id)} className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Expense Entry Modal */}
      <AddExpenseModal
        open={expenseModal}
        onClose={() => setExpenseModal(false)}
        user={user || { name: "Admin User", role: "ADMIN" }}
        categories={categories}
        onSuccess={(newExp, ledgerExp) => {
          const entry = ledgerExp
            ? {
                id: ledgerExp.id,
                date: ledgerExp.date,
                description: ledgerExp.description,
                amount: ledgerExp.amount,
                category: ledgerExp.category,
                addedBy: ledgerExp.addedBy ?? { name: user?.name || "Admin User" },
              }
            : {
                id: newExp.id,
                date: newExp.expenseDate,
                description: newExp.note ? `[${newExp.categoryLabel}] ${newExp.note}` : newExp.categoryLabel,
                amount: newExp.amount,
                category: newExp.categoryLabel,
                addedBy: { name: user?.name || "Admin User" },
              };
          setExpenses((prev) => [entry, ...prev]);
          router.refresh();
        }}
      />

      {/* Asset Modal */}
      <Modal open={assetModal} onClose={() => setAssetModal(false)} title="Add Vehicle / Agency Asset" size="lg">
        <form onSubmit={handleAsset} className="space-y-4">
          {error && <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Asset Type *</label>
              <select value={assetForm.assetType} onChange={(e) => setAssetForm({ ...assetForm, assetType: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
                <option value="VEHICLE">Vehicle</option>
                <option value="AGENCY">Agency</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Name / Reg. No. *</label>
              <input value={assetForm.name} onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })} placeholder="e.g., MH12AB1234 or Agency License" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Registration Date *</label>
              <CalendarPicker value={assetForm.registrationDate} onChange={(d) => setAssetForm({ ...assetForm, registrationDate: d })} clearable={false} className="w-full" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Last Renewal</label>
              <CalendarPicker value={assetForm.lastRenewalDate} onChange={(d) => setAssetForm({ ...assetForm, lastRenewalDate: d })} className="w-full" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Next Renewal Date ⚠️</label>
              <CalendarPicker value={assetForm.nextRenewalDate} onChange={(d) => setAssetForm({ ...assetForm, nextRenewalDate: d })} allowFuture className="w-full" />
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">Alerts shown when &lt;30 days</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Asset Value (₹)</label>
              <input type="number" min="0" value={assetForm.price} onChange={(e) => setAssetForm({ ...assetForm, price: e.target.value })} placeholder="0" className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Comment</label>
              <input value={assetForm.comment} onChange={(e) => setAssetForm({ ...assetForm, comment: e.target.value })} placeholder="Any notes..." className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setAssetModal(false)} className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer">Cancel</button>
            <button type="submit" disabled={isPending} className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer">{isPending ? "Saving..." : "Add Asset"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
