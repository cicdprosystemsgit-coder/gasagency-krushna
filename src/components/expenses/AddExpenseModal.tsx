"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
import {
  PlusCircle,
  Clock,
  UploadCloud,
  Trash2,
  Hourglass,
  FileText,
} from "lucide-react";
import { submitEmployeeExpense } from "@/app/actions/expenses";

interface UserProfile {
  name: string;
  email?: string;
  role: string;
}

interface CategoryOption {
  id: string;
  name: string;
  color?: string | null;
}

interface AddExpenseModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  categories?: CategoryOption[];
  onSuccess?: (newExpense: any, ledgerExpense?: any) => void;
}

export function AddExpenseModal({
  open,
  onClose,
  user,
  categories = [],
  onSuccess,
}: AddExpenseModalProps) {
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

  // Update real-time clock & default timestamp
  useEffect(() => {
    if (!open) return;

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
  }, [open]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const matchedCategory = categories.find((c) => c.id === selectedCategoryId);

    const finalCategoryName = matchedCategory
      ? matchedCategory.name
      : selectedCategoryId === "CUSTOM"
      ? customCategory.trim()
      : selectedCategoryId.trim();

    if (!finalCategoryName) {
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
      categoryLabel: finalCategoryName,
      amount: numericAmount,
      receiptUrl: uploadedUrl,
      receiptPublicId: uploadedPublicId,
      note: note.trim() || undefined,
    });

    setIsSubmitting(false);

    if (res.error) {
      toast.error(res.error);
    } else if (res.expense) {
      toast.success("Expense entry submitted successfully!");
      if (onSuccess) onSuccess(res.expense, res.ledgerExpense ?? undefined);

      // Reset form & close
      setAmount("");
      setNote("");
      setSelectedCategoryId("");
      setCustomCategory("");
      clearReceipt();
      onClose();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Add New Expense Entry" size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Real-time System Clock */}
        <div className="bg-slate-900 text-white rounded-xl p-3 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
            <Clock className="w-4 h-4 animate-pulse text-emerald-400" /> REAL-TIME CLOCK
          </div>
          <div className="text-xs font-mono font-bold tracking-wider text-emerald-400">
            {currentDateTime || "Loading..."}
          </div>
        </div>

        {/* User Details Card */}
        <div className="bg-slate-50 dark:bg-slate-900/60 rounded-lg p-3 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
            {user.name?.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {user.name}
            </div>
            {user.email && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
            )}
          </div>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 uppercase shrink-0">
            {user.role}
          </span>
        </div>

        {/* Editable Date & Time */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Expense Date & Time (Editable)
          </label>
          <input
            type="datetime-local"
            value={editableDateTime}
            onChange={(e) => setEditableDateTime(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            required
          />
        </div>

        {/* Category Dropdown */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Expense Category *
          </label>
          <select
            value={selectedCategoryId}
            onChange={(e) => {
              setSelectedCategoryId(e.target.value);
              if (e.target.value !== "CUSTOM") setCustomCategory("");
            }}
            className="w-full px-3 py-2 rounded-xl border bg-background text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none mb-2"
            required
          >
            <option value="">-- Select Category --</option>
            {categories.length > 0 ? (
              categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))
            ) : (
              <>
                <option value="Electricity">Electricity</option>
                <option value="Fuel">Fuel</option>
                <option value="Office Supplies">Office Supplies</option>
                <option value="Rent">Rent</option>
                <option value="Salary">Salary</option>
                <option value="Vehicle Maintenance">Vehicle Maintenance</option>
              </>
            )}
            <option value="CUSTOM">+ Other Custom Category</option>
          </select>

          {(selectedCategoryId === "CUSTOM" || (!selectedCategoryId && customCategory)) && (
            <input
              type="text"
              placeholder="Enter custom category name..."
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              required
            />
          )}
        </div>

        {/* Amount */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Amount (₹) *
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-semibold text-xs">
              ₹
            </div>
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full pl-7 pr-3 py-2 rounded-xl border text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              required
            />
          </div>
        </div>

        {/* Receipt Upload (Images → Cloudinary, PDF → Google Drive) */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Receipt Photo / PDF (Optional)
          </label>

          {receiptFile ? (
            <div className="relative rounded-xl overflow-hidden border p-2 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 overflow-hidden">
                {receiptPreview ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={receiptPreview}
                    alt="Receipt preview"
                    className="w-12 h-12 object-cover rounded-lg border shadow-sm flex-shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg border bg-rose-500/10 border-rose-500/30 flex items-center justify-center flex-shrink-0 text-rose-500">
                    <FileText className="w-6 h-6" />
                  </div>
                )}
                <div className="truncate text-xs">
                  <p className="font-semibold truncate">{receiptFile.name}</p>
                  <p className="text-slate-400">
                    {(receiptFile.size / 1024).toFixed(1)} KB
                    {!receiptPreview && " · PDF (saves to Google Drive)"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearReceipt}
                className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 transition flex-shrink-0"
                title="Remove receipt"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <label className="border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition text-center group">
              <UploadCloud className="w-6 h-6 text-slate-400 group-hover:text-blue-500 group-hover:scale-110 transition mb-1" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Click to upload receipt photo or PDF
              </span>
              <span className="text-[10px] text-slate-400 mt-0.5">
                JPG, PNG, WEBP or PDF up to 10MB (PDF saved to Google Drive)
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
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Note / Reason (Optional)
          </label>
          <textarea
            rows={2}
            placeholder="e.g. Fuel filling during cylinder delivery"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
          />
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isUploading}
            className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors disabled:opacity-50 flex items-center gap-1.5"
          >
            {isSubmitting || isUploading ? (
              <>
                <Hourglass className="w-3.5 h-3.5 animate-spin" />
                {isUploading ? "Uploading Receipt..." : "Submitting..."}
              </>
            ) : (
              <>
                <PlusCircle className="w-3.5 h-3.5" /> Submit Expense
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
