"use client";

import { useState, useTransition } from "react";
import {
  createExpenseCategory, updateExpenseCategory,
  deleteExpenseCategory, seedDefaultCategories,
} from "@/app/actions/expense-categories";
import { formatCurrency } from "@/lib/utils";
import { Plus, X, Pencil, Trash2, Zap, TrendingUp, AlertTriangle } from "lucide-react";

type Category = { id: string; name: string; monthlyBudget: number; color: string | null; isActive: boolean };
type BudgetItem = { id: string; name: string; color: string; budget: number; actual: number; remaining: number | null; pct: number | null; overspent: boolean };
type Expense = { id: string; description: string; amount: number; category: string; date: string; expenseCategory: { name: string; color: string } | null; addedBy: { name: string } };

type Props = {
  budgetData: BudgetItem[];
  uncategorizedSpend: number;
  categories: Category[];
  expenses: Expense[];
};

const COLORS = ["#2563EB", "#16A34A", "#D97706", "#DC2626", "#7C3AED", "#0891B2", "#EC4899", "#EA580C", "#6B7280", "#10B981"];

export function ExpenseCategoriesClient({ budgetData: initial, uncategorizedSpend, categories: initCats, expenses }: Props) {
  const [budgetData, setBudgetData] = useState<BudgetItem[]>(initial);
  const [categories, setCategories] = useState<Category[]>(initCats);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", monthlyBudget: "", color: COLORS[0] });

  const totalBudget = budgetData.reduce((s, d) => s + d.budget, 0);
  const totalActual = budgetData.reduce((s, d) => s + d.actual, 0);
  const overspentCount = budgetData.filter((d) => d.overspent).length;

  const handleSave = () => {
    if (!form.name.trim()) { setError("Name is required"); return; }
    startTransition(async () => {
      if (editId) {
        await updateExpenseCategory(editId, { name: form.name, monthlyBudget: Number(form.monthlyBudget) || 0, color: form.color });
        setCategories((prev) => prev.map((c) => c.id === editId ? { ...c, name: form.name, monthlyBudget: Number(form.monthlyBudget) || 0, color: form.color } : c));
      } else {
        const result = await createExpenseCategory({ name: form.name, monthlyBudget: Number(form.monthlyBudget) || 0, color: form.color });
        if ("error" in result && result.error) { setError(result.error); return; }
        if ("category" in result && result.category) setCategories((prev) => [...prev, result.category as Category]);
      }
      setShowForm(false); setEditId(null); setForm({ name: "", monthlyBudget: "", color: COLORS[0] }); setError(null);
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => {
      await deleteExpenseCategory(id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
    });
  };

  const handleSeedDefaults = () => {
    startTransition(async () => {
      await seedDefaultCategories();
      window.location.reload();
    });
  };

  const startEdit = (c: Category) => {
    setEditId(c.id); setForm({ name: c.name, monthlyBudget: String(c.monthlyBudget), color: c.color ?? COLORS[0] });
    setShowForm(true);
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-slate-900 dark:text-white">Expense Categories &amp; Budget</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Set monthly budgets and track spending by category</p>
        </div>
        <div className="flex items-center gap-2">
          {categories.length === 0 && (
            <button type="button" onClick={handleSeedDefaults} disabled={isPending} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer">
              <Zap className="w-3.5 h-3.5" /> Seed Defaults
            </button>
          )}
          <button type="button" onClick={() => { setShowForm(true); setEditId(null); setForm({ name: "", monthlyBudget: "", color: COLORS[0] }); }} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add Category
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: "Total Budget", value: formatCurrency(totalBudget), accent: "#2563EB", textCls: "text-blue-600 dark:text-blue-400" },
          { label: "Total Spent", value: formatCurrency(totalActual), accent: "#D97706", textCls: "text-amber-600 dark:text-amber-400" },
          { label: "Remaining", value: formatCurrency(totalBudget - totalActual), accent: totalBudget - totalActual >= 0 ? "#10B981" : "#E11D48", textCls: totalBudget - totalActual >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400" },
          { label: "Overspent Categories", value: String(overspentCount), accent: overspentCount > 0 ? "#E11D48" : "#10B981", textCls: overspentCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400" },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] p-4" style={{ borderTopColor: s.accent }}>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">{s.label}</p>
            <p className={`text-lg font-bold font-mono tabular-nums ${s.textCls}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Form */}
      {showForm && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">{editId ? "Edit Category" : "New Category"}</p>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="p-4 sm:p-5">
            <div className="grid sm:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Category Name *</label>
                <input className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Fuel" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Monthly Budget (₹)</label>
                <input className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" type="number" min="0" value={form.monthlyBudget} onChange={(e) => setForm({ ...form, monthlyBudget: e.target.value })} placeholder="0" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Color</label>
                <div className="flex gap-1.5 flex-wrap pt-1">
                  {COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => setForm({ ...form, color: c })} className="w-6 h-6 rounded-full transition-transform hover:scale-110 cursor-pointer" style={{ background: c, outline: form.color === c ? `2px solid ${c}` : "none", outlineOffset: 2 }} />
                  ))}
                </div>
              </div>
            </div>
            {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-3">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={handleSave} disabled={isPending} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50">{isPending ? "Saving…" : editId ? "Update" : "Create"}</button>
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Budget Progress Cards */}
      {budgetData.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {budgetData.map((item) => (
            <div key={item.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ background: item.color }} />
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                </div>
                {item.overspent && <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />}
              </div>
              <div className="flex items-end justify-between mb-2">
                <p className={`text-base font-bold font-mono tabular-nums ${item.overspent ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white"}`}>{formatCurrency(item.actual)}</p>
                {item.budget > 0 && <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">of {formatCurrency(item.budget)}</p>}
              </div>
              {item.budget > 0 && (
                <div className="w-full h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(item.pct ?? 0, 100)}%`,
                      background: item.overspent ? "#DC2626" : (item.pct ?? 0) > 80 ? "#D97706" : item.color,
                    }}
                  />
                </div>
              )}
              {item.budget > 0 && (
                <p className={`text-[11px] font-mono tabular-nums mt-1.5 ${item.overspent ? "text-rose-600 dark:text-rose-400" : "text-slate-500 dark:text-slate-400"}`}>
                  {item.overspent ? `Over by ${formatCurrency(Math.abs(item.remaining ?? 0))}` : `${formatCurrency(item.remaining ?? 0)} remaining`}
                </p>
              )}
            </div>
          ))}
          {uncategorizedSpend > 0 && (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Uncategorized</p>
              <p className="text-base font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">{formatCurrency(uncategorizedSpend)}</p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">Assign categories to track budgets</p>
            </div>
          )}
        </div>
      )}

      {/* Categories table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <p className="text-xs font-semibold text-slate-900 dark:text-white font-mono tabular-nums">Categories ({categories.length})</p>
        </div>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {categories.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              No categories yet. <button type="button" onClick={handleSeedDefaults} className="text-blue-600 dark:text-blue-400 underline">Seed defaults</button> or create one.
            </div>
          ) : categories.map((c) => (
            <div key={`mob-cat-${c.id}`} className="p-3.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-3.5 h-3.5 rounded-full shrink-0" style={{ background: c.color ?? "#6B7280" }} />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{c.name}</p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{c.monthlyBudget > 0 ? `Budget: ${formatCurrency(c.monthlyBudget)}` : "No budget limit"}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => startEdit(c)} title="Edit" className="btn-action btn-action-primary w-7 h-7 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => handleDelete(c.id)} title="Delete" className="btn-action btn-action-danger w-7 h-7 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Name</th>
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Monthly Budget</th>
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Color</th>
              <th className="py-2.5 px-4 w-24"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {categories.length === 0 ? (
              <tr><td colSpan={4} className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                No categories yet. <button type="button" onClick={handleSeedDefaults} className="text-blue-600 dark:text-blue-400 underline">Seed defaults</button> or create one.
              </td></tr>
            ) : categories.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <td className="py-3 px-4"><div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full" style={{ background: c.color ?? "#6B7280" }} /><span className="font-medium text-slate-900 dark:text-slate-100">{c.name}</span></div></td>
                <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">{c.monthlyBudget > 0 ? formatCurrency(c.monthlyBudget) : <span className="text-slate-400 dark:text-slate-500">No limit</span>}</td>
                <td className="py-3 px-4"><div className="w-5 h-5 rounded-md" style={{ background: c.color ?? "#6B7280" }} /></td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-1 justify-end">
                    <button
                      type="button"
                      onClick={() => startEdit(c)}
                      title="Edit"
                      className="btn-action btn-action-primary w-7 h-7 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      title="Delete"
                      className="btn-action btn-action-danger w-7 h-7 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {/* Recent expenses */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <p className="text-xs font-semibold text-slate-900 dark:text-white">This Month&apos;s Expenses</p>
        </div>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {expenses.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-slate-400 dark:text-slate-500">No expenses this month</div>
          ) : expenses.map((e) => (
            <div key={`mob-exp-${e.id}`} className="p-3.5 flex items-start justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">{e.description}</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  {e.expenseCategory ? e.expenseCategory.name : e.category} · {new Date(e.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} · {e.addedBy.name}
                </p>
              </div>
              <span className="font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 shrink-0">{formatCurrency(e.amount)}</span>
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Description</th>
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Category</th>
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-right">Amount</th>
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Date</th>
              <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {expenses.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">No expenses this month</td></tr>
            ) : expenses.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{e.description}</td>
                <td className="py-3 px-4">
                  {e.expenseCategory ? (
                    <span className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full" style={{ background: e.expenseCategory.color ?? "#6B7280" }} />
                      {e.expenseCategory.name}
                    </span>
                  ) : <span className="badge badge-neutral">{e.category}</span>}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">{formatCurrency(e.amount)}</td>
                <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">{new Date(e.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</td>
                <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{e.addedBy.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
