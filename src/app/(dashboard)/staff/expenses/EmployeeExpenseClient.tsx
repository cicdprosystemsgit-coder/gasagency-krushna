"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  Receipt,
  PlusCircle,
  Clock,
  UserCheck,
  UploadCloud,
  CheckCircle2,
  XCircle,
  Hourglass,
  FileText,
  Trash2,
  Eye,
  IndianRupee,
  Sparkles,
  Tag,
  AlertCircle,
} from "lucide-react";
import { submitEmployeeExpense, deleteEmployeeExpense } from "@/app/actions/expenses";
import { isGoogleDriveUrl } from "@/lib/photo-utils";
import { PhotoPreviewModal } from "@/components/ui/PhotoPreviewModal";

interface UserProfile {
  name: string;
  email: string;
  role: string;
}

interface CategoryOption {
  id: string;
  name: string;
  color?: string | null;
}

interface EmployeeExpenseItem {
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

interface EmployeeExpenseClientProps {
  user: UserProfile;
  categories: CategoryOption[];
  initialExpenses: EmployeeExpenseItem[];
}

export default function EmployeeExpenseClient({
  user,
  categories,
  initialExpenses,
}: EmployeeExpenseClientProps) {
  const confirm = useConfirm();
  const router = useRouter();
  // Live Date Time State
  const [currentDateTime, setCurrentDateTime] = useState<string>("");
  const [editableDateTime, setEditableDateTime] = useState<string>("");

  // Form State
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [customCategory, setCustomCategory] = useState<string>("");
  const [amount, setAmount] = useState<string>("");
  const [note, setNote] = useState<string>("");

  // File Upload State
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // List & Filter State
  const [expenses, setExpenses] = useState<EmployeeExpenseItem[]>(initialExpenses);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedReceiptUrl, setSelectedReceiptUrl] = useState<string | null>(null);

  // Update real-time clock and default editable field
  useEffect(() => {
    const formatForInput = (d: Date) => {
      const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
      const yyyy = d.getFullYear();
      const mm = pad(d.getMonth() + 1);
      const dd = pad(d.getDate());
      const hh = pad(d.getHours());
      const min = pad(d.getMinutes());
      return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
    };

    const now = new Date();
    setEditableDateTime(formatForInput(now));

    const interval = setInterval(() => {
      const tick = new Date();
      setCurrentDateTime(
        tick.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      );
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      e.target.value = "";
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error("File size exceeds 10MB");
      e.target.value = "";
      return;
    }

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const isImage = file.type.startsWith("image/");
    if (!isPdf && !isImage) {
      toast.error("Please select an image (JPG, PNG, WEBP) or PDF file.");
      e.target.value = "";
      return;
    }

    setReceiptFile(file);

    if (isImage) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setReceiptPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    } else {
      setReceiptPreview(null);
    }

    e.target.value = "";
  };

  const clearReceipt = () => {
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const FALLBACK_CATEGORIES = [
    "Fuel / Petrol",
    "Vehicle Maintenance",
    "Office Supplies",
    "Refreshments / Food",
    "Travel / Auto Fare",
  ];
  const existingCatNames = new Set(categories.map((c) => c.name.trim().toLowerCase()));
  const fallbackOptions = FALLBACK_CATEGORIES.filter(
    (name) => !existingCatNames.has(name.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const matchedCategory = categories.find((c) => c.id === selectedCategoryId);
    const finalCategory = matchedCategory
      ? matchedCategory.name
      : selectedCategoryId === "CUSTOM"
      ? customCategory.trim()
      : selectedCategoryId.trim();

    if (!finalCategory) {
      toast.error("Please select or enter an expense category.");
      return;
    }

    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Please enter a valid expense amount.");
      return;
    }

    const parsedDate = new Date(editableDateTime);
    if (Number.isNaN(parsedDate.getTime())) {
      toast.error("Please enter a valid expense date and time.");
      return;
    }

    setIsSubmitting(true);
    let uploadedUrl: string | undefined = undefined;
    let uploadedPublicId: string | undefined = undefined;

    // Upload receipt (images → Cloudinary, PDFs → Google Drive)
    if (receiptFile) {
      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append("file", receiptFile);

        const uploadRes = await fetch("/api/upload-receipt", {
          method: "POST",
          body: formData,
        });

        const uploadData = await uploadRes.json();

        if (!uploadRes.ok || uploadData.error) {
          throw new Error(uploadData.error || "Receipt upload failed");
        }

        uploadedUrl = uploadData.url;
        uploadedPublicId = uploadData.publicId;
      } catch (err: unknown) {
        setIsUploading(false);
        setIsSubmitting(false);
        toast.error(err instanceof Error ? err.message : "Failed to upload receipt file");
        return;
      }
      setIsUploading(false);
    }

    // Submit expense server action
    const res = await submitEmployeeExpense({
      expenseDate: parsedDate.toISOString(),
      categoryId: matchedCategory ? matchedCategory.id : undefined,
      categoryLabel: finalCategory,
      amount: numericAmount,
      receiptUrl: uploadedUrl,
      receiptPublicId: uploadedPublicId,
      note: note.trim() || undefined,
    });

    setIsSubmitting(false);

    if (res.error) {
      toast.error(res.error);
    } else if (res.expense) {
      toast.success("Expense request submitted successfully!");
      setExpenses((prev) => [res.expense as EmployeeExpenseItem, ...prev]);

      // Reset form
      setAmount("");
      setNote("");
      setSelectedCategoryId("");
      setCustomCategory("");
      clearReceipt();
      router.refresh();
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({
      title: "Cancel Expense Request",
      message: "Are you sure you want to cancel this pending expense request?",
      confirmText: "Cancel Request",
      variant: "danger",
    });
    if (!ok) return;

    const res = await deleteEmployeeExpense(id);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success("Expense request deleted");
      setExpenses(expenses.filter((item) => item.id !== id));
    }
  };

  const filteredExpenses = expenses.filter((item) => {
    if (statusFilter === "ALL") return true;
    return item.status === statusFilter;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <Hourglass className="w-3.5 h-3.5 animate-spin" /> Pending Review
          </span>
        );
      case "MANAGER_APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
            <UserCheck className="w-3.5 h-3.5" /> Manager Approved
          </span>
        );
      case "APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="w-3.5 h-3.5" /> Final Approved
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            <XCircle className="w-3.5 h-3.5" /> Rejected
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Header Banner */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] p-4 sm:p-5" style={{ borderTopColor: "#2563EB" }}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-[11px] font-semibold mb-2">
              <Sparkles className="w-3 h-3" /> Employee Portal
            </div>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight">Expense Claim &amp; Reimbursement</h1>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5 text-xs max-w-xl">
              Submit your operational, travel, or fuel expenses with receipt verification for manager &amp; admin approval.
            </p>
          </div>

          {/* Live Real-time Clock Widget */}
          <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-md px-3.5 py-2.5 min-w-[220px] md:text-right flex flex-col justify-center">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 md:justify-end">
              <Clock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> System Clock
            </div>
            <div className="text-sm font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
              {currentDateTime || "Loading Clock..."}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Submission Form */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 rounded-lg border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
            <div className="flex items-center gap-3 pb-3.5 mb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="p-2 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800/60">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-semibold text-sm text-slate-900 dark:text-white">New Expense Entry</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Auto-linked with your employee account</p>
              </div>
            </div>

            {/* Auto-Fetched Employee Details Card */}
            <div className="bg-slate-50 dark:bg-slate-900/70 rounded-md p-3 mb-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-blue-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                {user.name?.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
              </div>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 uppercase tracking-wider">
                {user.role}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Editable Real-Time Date & Time */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Expense Date &amp; Time (Editable)
                </label>
                <div className="relative">
                  <input
                    type="datetime-local"
                    value={editableDateTime}
                    onChange={(e) => setEditableDateTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-xs focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                    required
                  />
                </div>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Pre-filled with current system timestamp. Modify if recording past expense.
                </p>
              </div>

              {/* Category Dropdown & Custom Label */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Expense Category *
                </label>
                <select
                  value={selectedCategoryId}
                  onChange={(e) => {
                    setSelectedCategoryId(e.target.value);
                    if (e.target.value !== "CUSTOM") setCustomCategory("");
                  }}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none mb-2"
                  required
                >
                  <option value="">-- Select Category --</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                  {fallbackOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value="CUSTOM">+ Other Custom Category</option>
                </select>

                {(selectedCategoryId === "CUSTOM" || (!selectedCategoryId && customCategory)) && (
                  <input
                    type="text"
                    placeholder="Enter custom category name..."
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                    required
                  />
                )}
              </div>

              {/* Amount */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Amount (₹) *
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500 font-semibold text-xs">
                    ₹
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full pl-7 pr-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-mono tabular-nums font-semibold focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* Receipt Upload (Images → Cloudinary, PDF → Google Drive) */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Receipt Photo / PDF (Optional)
                </label>

                {receiptFile ? (
                  <div className="relative rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 p-2 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 overflow-hidden">
                      {receiptPreview ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={receiptPreview}
                          alt="Receipt preview"
                          className="w-12 h-12 object-cover rounded-md border border-slate-200 dark:border-slate-700 flex-shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-md border bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 flex items-center justify-center flex-shrink-0 text-rose-600 dark:text-rose-400">
                          <FileText className="w-5 h-5" />
                        </div>
                      )}
                      <div className="truncate text-xs">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{receiptFile.name}</p>
                        <p className="text-slate-500 dark:text-slate-400 font-mono">
                          {(receiptFile.size / 1024).toFixed(1)} KB
                          {!receiptPreview && " · PDF (saves to Google Drive)"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={clearReceipt}
                      className="p-1.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition flex-shrink-0 cursor-pointer"
                      title="Remove receipt"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="border border-dashed border-slate-300 dark:border-slate-700 rounded-md p-4 flex flex-col items-center justify-center cursor-pointer bg-slate-50/70 dark:bg-slate-900/50 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition text-center group">
                    <UploadCloud className="w-7 h-7 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition mb-1.5" />
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Click to upload receipt photo or PDF
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                      JPG, PNG, WEBP, PDF up to 10MB (PDF saved to Google Drive)
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Optional Note */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Note / Reason (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Emergency fuel filling during cylinder delivery round 2"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting || isUploading}
                className="w-full py-2.5 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting || isUploading ? (
                  <>
                    <Hourglass className="w-3.5 h-3.5 animate-spin" />
                    {isUploading ? "Uploading Receipt..." : "Submitting Claim..."}
                  </>
                ) : (
                  <>
                    <PlusCircle className="w-3.5 h-3.5" /> Submit Expense Request
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Expense History & Approvals Status */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 rounded-lg border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 mb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/60">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-semibold text-sm text-slate-900 dark:text-white">My Claim History</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Track approval status from Manager &amp; Admin</p>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                {["ALL", "PENDING", "APPROVED", "REJECTED"].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                      statusFilter === tab
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50/50 dark:bg-slate-900/40">
                <Receipt className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No expense claims found.</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Fill out the form on the left to submit a new expense.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredExpenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:bg-white dark:hover:bg-slate-900 transition-colors space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-slate-900 dark:text-white">
                            {exp.categoryLabel}
                          </span>
                          <span className="text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 flex items-center">
                            ₹{exp.amount.toLocaleString("en-IN")}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {new Date(exp.expenseDate).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {getStatusBadge(exp.status)}
                        {exp.status === "PENDING" && (
                          <button
                            type="button"
                            onClick={() => handleDelete(exp.id)}
                            title="Cancel Request"
                            className="p-1.5 rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {exp.note && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-[#0F172A] p-2.5 rounded-md border border-slate-200 dark:border-slate-800">
                        <span className="font-semibold text-slate-900 dark:text-white">Note: </span>
                        {exp.note}
                      </p>
                    )}

                    {/* Manager / Admin Notes */}
                    {exp.managerNote && (
                      <div className="text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 p-2 rounded-md border border-blue-200 dark:border-blue-800/60">
                        <span className="font-semibold">Manager ({exp.manager?.name || "Manager"}): </span>
                        {exp.managerNote}
                      </div>
                    )}
                    {exp.adminNote && (
                      <div className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-md border border-emerald-200 dark:border-emerald-800/60">
                        <span className="font-semibold">Admin ({exp.admin?.name || "Admin"}): </span>
                        {exp.adminNote}
                      </div>
                    )}

                    {/* Receipt thumbnail button */}
                    {exp.receiptUrl && (
                      <div className="pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedReceiptUrl(exp.receiptUrl!)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          {isGoogleDriveUrl(exp.receiptUrl) || exp.receiptUrl.toLowerCase().includes(".pdf")
                            ? "View Uploaded PDF Receipt"
                            : "View Uploaded Receipt Photo"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Receipt Photo Modal */}
      <PhotoPreviewModal
        url={selectedReceiptUrl}
        title="Receipt Verification Photo"
        subtitle="Uploaded expense receipt documentation"
        onClose={() => setSelectedReceiptUrl(null)}
      />
    </div>
  );
}
