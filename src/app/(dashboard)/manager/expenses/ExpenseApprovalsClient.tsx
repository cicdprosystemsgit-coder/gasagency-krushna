"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  FileText,
  UserCheck,
  Hourglass,
  IndianRupee,
  Receipt,
  Search,
  Filter,
  ShieldCheck,
  MessageSquare,
  Plus,
} from "lucide-react";
import { managerReviewEmployeeExpense } from "@/app/actions/expenses";
import { AddExpenseModal } from "@/components/expenses/AddExpenseModal";
import { ExpenseCategoriesClient } from "../../admin/expense-categories/ExpenseCategoriesClient";
import { getPhotoDisplayUrl, getPhotoFullResUrl } from "@/lib/photo-utils";
import { PhotoPreviewModal } from "@/components/ui/PhotoPreviewModal";

interface ExpenseItem {
  id: string;
  expenseDate: string | Date;
  categoryLabel: string;
  amount: number;
  receiptUrl?: string | null;
  receiptPublicId?: string | null;
  note?: string | null;
  status: "PENDING" | "MANAGER_APPROVED" | "APPROVED" | "REJECTED";
  managerNote?: string | null;
  adminNote?: string | null;
  createdAt: string | Date;
  submittedBy?: { name: string; email: string; role: string };
  manager?: { name: string } | null;
  admin?: { name: string } | null;
}

interface ExpenseApprovalsClientProps {
  initialExpenses: ExpenseItem[];
  user?: { name: string; email?: string; role: string };
  categories?: any[];
  budgetData?: any[];
  uncategorizedSpend?: number;
}

export default function ExpenseApprovalsClient({
  initialExpenses,
  user,
  categories,
  budgetData = [],
  uncategorizedSpend = 0,
}: ExpenseApprovalsClientProps) {
  const [expenses, setExpenses] = useState<ExpenseItem[]>(initialExpenses);
  const [mainTab, setMainTab] = useState<"CLAIMS" | "CATEGORIES">("CLAIMS");
  const [activeTab, setActiveTab] = useState<"PENDING" | "APPROVED" | "REJECTED" | "ALL">("PENDING");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [addExpenseModalOpen, setAddExpenseModalOpen] = useState<boolean>(false);
  const [reviewNoteModal, setReviewNoteModal] = useState<{
    id: string;
    action: "APPROVE" | "REJECT";
    category: string;
    amount: number;
    employeeName: string;
  } | null>(null);
  const [noteInput, setNoteInput] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [selectedReceiptUrl, setSelectedReceiptUrl] = useState<string | null>(null);

  const handleReviewAction = async (id: string, action: "APPROVE" | "REJECT", note?: string) => {
    setIsSubmitting(true);
    const res = await managerReviewEmployeeExpense(id, action, note);
    setIsSubmitting(false);

    if (res.error) {
      toast.error(res.error);
    } else if (res.expense) {
      toast.success(
        action === "APPROVE"
          ? "Expense approved! Sent to Admin for final approval."
          : "Expense claim rejected."
      );
      setExpenses((prev) =>
        prev.map((item) => (item.id === id ? (res.expense as any) : item))
      );
      setReviewNoteModal(null);
      setNoteInput("");
    }
  };

  const pendingCount = expenses.filter((e) => e.status === "PENDING").length;
  const pendingAmount = expenses
    .filter((e) => e.status === "PENDING")
    .reduce((sum, e) => sum + e.amount, 0);

  const managerApprovedCount = expenses.filter(
    (e) => e.status === "MANAGER_APPROVED" || e.status === "APPROVED"
  ).length;
  const rejectedCount = expenses.filter((e) => e.status === "REJECTED").length;

  const filteredExpenses = expenses.filter((item) => {
    // Tab filter
    if (activeTab === "PENDING" && item.status !== "PENDING") return false;
    if (
      activeTab === "APPROVED" &&
      item.status !== "MANAGER_APPROVED" &&
      item.status !== "APPROVED"
    )
      return false;
    if (activeTab === "REJECTED" && item.status !== "REJECTED") return false;

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const empName = item.submittedBy?.name.toLowerCase() || "";
      const cat = item.categoryLabel.toLowerCase();
      const noteStr = item.note?.toLowerCase() || "";
      return empName.includes(q) || cat.includes(q) || noteStr.includes(q);
    }
    return true;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/20">
            <Hourglass className="w-3.5 h-3.5 animate-spin" /> Pending Manager Review
          </span>
        );
      case "MANAGER_APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 border border-blue-500/20">
            <UserCheck className="w-3.5 h-3.5" /> Approved by Manager (Awaiting Admin)
          </span>
        );
      case "APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
            <CheckCircle2 className="w-3.5 h-3.5" /> Final Approved by Admin
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 border border-rose-500/20">
            <XCircle className="w-3.5 h-3.5" /> Rejected
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Navigation Tabs */}
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setMainTab("CLAIMS")}
          className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
            mainTab === "CLAIMS"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          Employee Claims &amp; Approvals
        </button>
        <button
          type="button"
          onClick={() => setMainTab("CATEGORIES")}
          className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
            mainTab === "CATEGORIES"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          Expense Categories &amp; Budgets
        </button>
      </div>

      {mainTab === "CATEGORIES" ? (
        <ExpenseCategoriesClient
          budgetData={budgetData}
          uncategorizedSpend={uncategorizedSpend}
          categories={categories || []}
          expenses={[]}
        />
      ) : (
        <>
          {/* Metrics Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] flex items-center justify-between" style={{ borderTopColor: "#D97706" }}>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Pending Claims
            </p>
            <h3 className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
              {pendingCount}
            </h3>
          </div>
          <div className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
            <Hourglass className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] flex items-center justify-between" style={{ borderTopColor: "#2563EB" }}>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Pending Amount
            </p>
            <h3 className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              ₹{pendingAmount.toLocaleString("en-IN")}
            </h3>
          </div>
          <div className="p-2.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
            <IndianRupee className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] flex items-center justify-between" style={{ borderTopColor: "#10B981" }}>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Approved Claims
            </p>
            <h3 className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
              {managerApprovedCount}
            </h3>
          </div>
          <div className="p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] flex items-center justify-between" style={{ borderTopColor: "#E11D48" }}>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Rejected Claims
            </p>
            <h3 className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
              {rejectedCount}
            </h3>
          </div>
          <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400">
            <XCircle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Control Bar: Tabs & Search */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-x-auto">
          {(["PENDING", "APPROVED", "REJECTED", "ALL"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-3.5 py-1.5 rounded text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === tab
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {tab === "PENDING"
                ? `Pending (${pendingCount})`
                : tab === "APPROVED"
                ? "Approved"
                : tab === "REJECTED"
                ? "Rejected"
                : "All Claims"}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative min-w-[220px] flex-1 sm:flex-none">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              placeholder="Search employee, category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setAddExpenseModalOpen(true)}
            className="px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Expense
          </button>
        </div>
      </div>

      {/* Expense Approvals List */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filteredExpenses.length === 0 ? (
          <div className="text-center py-12">
            <Receipt className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">No expense claims found.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredExpenses.map((exp) => (
              <div
                key={exp.id}
                className="p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">
                      {exp.submittedBy?.name || "Unknown Staff"}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 uppercase">
                      {exp.submittedBy?.role || "STAFF"}
                    </span>
                    {getStatusBadge(exp.status)}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 rounded-md">
                      {exp.categoryLabel}
                    </span>
                    <span className="text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      ₹{exp.amount.toLocaleString("en-IN")}
                    </span>
                    <span className="flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(exp.expenseDate).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>

                  {exp.note && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 max-w-2xl">
                      <span className="font-semibold text-slate-900 dark:text-white">Note: </span>
                      {exp.note}
                    </p>
                  )}

                  {/* Manager/Admin review comments */}
                  {exp.managerNote && (
                    <p className="text-xs text-blue-600 dark:text-blue-400">
                      <span className="font-semibold">Manager Note: </span>
                      {exp.managerNote}
                    </p>
                  )}
                  {exp.adminNote && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      <span className="font-semibold">Admin Note: </span>
                      {exp.adminNote}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {exp.receiptUrl && (
                    <button
                      type="button"
                      onClick={() => setSelectedReceiptUrl(exp.receiptUrl!)}
                      className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Receipt Photo
                    </button>
                  )}

                  {exp.status === "PENDING" && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setReviewNoteModal({
                            id: exp.id,
                            action: "APPROVE",
                            category: exp.categoryLabel,
                            amount: exp.amount,
                            employeeName: exp.submittedBy?.name || "Staff",
                          })
                        }
                        className="px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setReviewNoteModal({
                            id: exp.id,
                            action: "REJECT",
                            category: exp.categoryLabel,
                            amount: exp.amount,
                            employeeName: exp.submittedBy?.name || "Staff",
                          })
                        }
                        className="px-3.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Review Modal (Note input) */}
      {reviewNoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#0F172A] rounded-lg p-5 max-w-md w-full border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {reviewNoteModal.action === "APPROVE" ? "Approve Expense Claim" : "Reject Expense Claim"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Confirm action for <span className="font-semibold text-slate-900 dark:text-white">{reviewNoteModal.employeeName}</span>&apos;s{" "}
              <span className="font-semibold text-slate-900 dark:text-white">{reviewNoteModal.category}</span> claim of{" "}
              <span className="font-mono font-semibold text-slate-900 dark:text-white">₹{reviewNoteModal.amount.toLocaleString("en-IN")}</span>.
            </p>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                Manager Remark / Note (Optional)
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Verified with fuel bill receipt."
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                className="w-full p-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setReviewNoteModal(null);
                  setNoteInput("");
                }}
                className="px-3.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  handleReviewAction(reviewNoteModal.id, reviewNoteModal.action, noteInput)
                }
                className={`px-3.5 py-1.5 rounded-md text-white text-xs font-semibold transition-colors cursor-pointer ${
                  reviewNoteModal.action === "APPROVE"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {isSubmitting ? "Processing..." : `Confirm ${reviewNoteModal.action === "APPROVE" ? "Approval" : "Rejection"}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Photo Modal */}
      <PhotoPreviewModal
        url={selectedReceiptUrl}
        title="Receipt Verification Photo"
        subtitle="Manager review of uploaded expense receipt"
        onClose={() => setSelectedReceiptUrl(null)}
      />
      </>
      )}
      {/* Add Expense Entry Modal */}
      <AddExpenseModal
        open={addExpenseModalOpen}
        onClose={() => setAddExpenseModalOpen(false)}
        user={user || { name: "Manager User", role: "MANAGER" }}
        categories={categories}
        onSuccess={(newExp) => {
          setExpenses((prev) => [newExp, ...prev]);
        }}
      />
    </div>
  );
}
