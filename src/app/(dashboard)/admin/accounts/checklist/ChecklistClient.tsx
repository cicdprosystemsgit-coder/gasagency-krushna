"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, MotionConfig } from "framer-motion";
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Percent,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { cn, formatDate } from "@/lib/utils";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  clearCompletedPriorityTasks,
  createPriorityTask,
  deletePriorityTask,
  togglePriorityTaskStatus,
  updatePriorityTask,
  type PriorityTaskDTO,
} from "@/app/actions/priority-tasks";
import {
  PRIORITY_TASK_CATEGORIES,
  PRIORITY_TASK_LEVELS,
} from "@/lib/validation/priority-tasks";
import { ErpCircularProgressRing } from "@/components/dashboard/DashboardErpPrimitives";

export interface LiveWorkflowSummaryItem {
  label: string;
  pending: number;
  href: string;
}

const PRIORITY_META: Record<
  PriorityTaskDTO["priority"],
  { label: string; rank: number; badge: string; borderLeft: string }
> = {
  URGENT: {
    label: "Urgent",
    rank: 4,
    badge:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
    borderLeft: "border-l-2 border-l-rose-500",
  },
  HIGH: {
    label: "High",
    rank: 3,
    badge:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    borderLeft: "border-l-2 border-l-amber-500",
  },
  MEDIUM: {
    label: "Medium",
    rank: 2,
    badge:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    borderLeft: "border-l-2 border-l-blue-500",
  },
  LOW: {
    label: "Low",
    rank: 1,
    badge:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    borderLeft: "border-l-2 border-l-slate-400",
  },
};

const CATEGORY_META: Record<string, { label: string; badge: string }> = {
  FINANCE: {
    label: "FINANCE",
    badge:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  },
  PAYMENT: {
    label: "PAYMENT",
    badge:
      "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
  },
  COMPLIANCE: {
    label: "COMPLIANCE",
    badge:
      "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
  },
  OPERATIONS: {
    label: "OPERATIONS",
    badge:
      "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30",
  },
  FOLLOW_UP: {
    label: "FOLLOW UP",
    badge:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  },
  GENERAL: {
    label: "GENERAL",
    badge:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function getDueState(
  task: PriorityTaskDTO,
  todayKey: string
): "overdue" | "today" | "upcoming" | "none" {
  if (!task.dueDate || task.status === "COMPLETED") return "none";
  const key = task.dueDate.slice(0, 10);
  if (key < todayKey) return "overdue";
  if (key === todayKey) return "today";
  return "upcoming";
}

export function ChecklistClient({
  initialTasks,
  workflows,
  todayKey,
  themeColor,
}: {
  initialTasks: PriorityTaskDTO[];
  workflows: LiveWorkflowSummaryItem[];
  todayKey: string;
  themeColor?: string | null;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const brand = themeColor || "#2563EB";
  const [isPending, startTransition] = useTransition();

  const [tasks, setTasks] = useState<PriorityTaskDTO[]>(initialTasks);
  const [prevInitialTasks, setPrevInitialTasks] = useState<PriorityTaskDTO[]>(initialTasks);
  if (initialTasks !== prevInitialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(initialTasks);
  }

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "DUE" | "COMPLETED">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"priority" | "due" | "newest">("priority");

  const [quickTitle, setQuickTitle] = useState("");
  const [quickCategory, setQuickCategory] = useState<string>("FINANCE");
  const [quickPriority, setQuickPriority] = useState<PriorityTaskDTO["priority"]>("MEDIUM");
  const [quickDueDate, setQuickDueDate] = useState<string>(todayKey);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const [editorModal, setEditorModal] = useState<{
    mode: "create" | "edit";
    id?: string;
    title: string;
    description: string;
    category: string;
    priority: PriorityTaskDTO["priority"];
    status: PriorityTaskDTO["status"];
    dueDate: string;
  } | null>(null);

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === "COMPLETED").length;
    const pending = total - completed;
    const highUrgent = tasks.filter(
      (t) => t.status === "PENDING" && (t.priority === "HIGH" || t.priority === "URGENT")
    ).length;
    const dueOrOverdue = tasks.filter((t) => {
      const ds = getDueState(t, todayKey);
      return ds === "overdue" || ds === "today";
    }).length;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, highUrgent, dueOrOverdue, completionPct };
  }, [tasks, todayKey]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (statusFilter === "PENDING" && t.status !== "PENDING") return false;
        if (statusFilter === "COMPLETED" && t.status !== "COMPLETED") return false;
        if (statusFilter === "DUE") {
          const ds = getDueState(t, todayKey);
          if (ds !== "overdue" && ds !== "today") return false;
        }
        if (categoryFilter !== "ALL" && t.category !== categoryFilter) return false;
        if (priorityFilter !== "ALL" && t.priority !== priorityFilter) return false;
        if (
          q &&
          !t.title.toLowerCase().includes(q) &&
          !(t.description ?? "").toLowerCase().includes(q) &&
          !t.category.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === "PENDING" ? -1 : 1;
        if (sortBy === "priority") {
          const diff = PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank;
          if (diff !== 0) return diff;
        }
        if (sortBy === "due" || sortBy === "priority") {
          const da = a.dueDate ?? "9999-12-31";
          const db = b.dueDate ?? "9999-12-31";
          if (da !== db) return da.localeCompare(db);
        }
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [tasks, search, statusFilter, categoryFilter, priorityFilter, sortBy, todayKey]);

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) {
      toast.error("Please enter a task title");
      return;
    }
    startTransition(async () => {
      const res = await createPriorityTask({
        title,
        category: quickCategory,
        priority: quickPriority,
        dueDate: quickDueDate || null,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      if (res.task) {
        setTasks((prev) => [res.task!, ...prev]);
        setQuickTitle("");
        toast.success("Task added to checklist");
        router.refresh();
      }
    });
  }

  async function handleSaveModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editorModal) return;
    if (!editorModal.title.trim()) {
      toast.error("Task title is required");
      return;
    }

    startTransition(async () => {
      if (editorModal.mode === "create") {
        const res = await createPriorityTask({
          title: editorModal.title.trim(),
          description: editorModal.description.trim() || null,
          category: editorModal.category,
          priority: editorModal.priority,
          dueDate: editorModal.dueDate || null,
        });
        if (res.error) {
          toast.error(res.error);
          return;
        }
        if (res.task) {
          setTasks((prev) => [res.task!, ...prev]);
          setEditorModal(null);
          toast.success("Task created");
          router.refresh();
        }
      } else if (editorModal.id) {
        const res = await updatePriorityTask(editorModal.id, {
          title: editorModal.title.trim(),
          description: editorModal.description.trim() || null,
          category: editorModal.category,
          priority: editorModal.priority,
          status: editorModal.status,
          dueDate: editorModal.dueDate || null,
        });
        if (res.error) {
          toast.error(res.error);
          return;
        }
        if (res.task) {
          setTasks((prev) => prev.map((t) => (t.id === res.task!.id ? res.task! : t)));
          setEditorModal(null);
          toast.success("Task updated");
          router.refresh();
        }
      }
    });
  }

  async function handleToggle(task: PriorityTaskDTO) {
    setBusyTaskId(task.id);
    const res = await togglePriorityTaskStatus(task.id);
    setBusyTaskId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    if (res.task) {
      setTasks((prev) => prev.map((t) => (t.id === res.task!.id ? res.task! : t)));
      toast.success(res.task.status === "COMPLETED" ? "Marked complete" : "Reopened as pending");
      router.refresh();
    }
  }

  async function handleDelete(task: PriorityTaskDTO) {
    const ok = await confirm({
      title: "Delete Priority Task",
      message: `Remove "${task.title}" permanently from your checklist?`,
      confirmText: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    setBusyTaskId(task.id);
    const res = await deletePriorityTask(task.id);
    setBusyTaskId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    toast.success("Task deleted");
    router.refresh();
  }

  async function handleClearCompleted() {
    if (stats.completed === 0) return;
    const ok = await confirm({
      title: "Clear Completed Tasks",
      message: `Permanently delete all ${stats.completed} completed checklist task${stats.completed === 1 ? "" : "s"}?`,
      confirmText: "Clear Completed",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await clearCompletedPriorityTasks();
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setTasks((prev) => prev.filter((t) => t.status !== "COMPLETED"));
      toast.success(`Cleared ${res.count ?? 0} completed tasks`);
      router.refresh();
    });
  }

  async function handleAddWorkflowFollowUp(wf: LiveWorkflowSummaryItem) {
    startTransition(async () => {
      const res = await createPriorityTask({
        title: `Follow up: ${wf.label} (${wf.pending} pending)`,
        description: `Created from Personal Finance Checklist — track completion at ${wf.href}`,
        category: "OPERATIONS",
        priority: "HIGH",
        dueDate: todayKey,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      if (res.task) {
        setTasks((prev) => [res.task!, ...prev]);
        toast.success("Added follow-up task");
        router.refresh();
      }
    });
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5 pb-8">
        {/* ── KPI Summary Strip ── */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          {[
            {
              label: "Pending Tasks",
              val: stats.pending,
              sub: `${stats.total} total items`,
              color: "#3B82F6",
              text: "text-blue-600 dark:text-blue-400",
              icon: ListChecks,
              well: "bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400",
            },
            {
              label: "Due Today / Overdue",
              val: stats.dueOrOverdue,
              sub: "Needs attention",
              color: "#F43F5E",
              text: "text-rose-600 dark:text-rose-400",
              icon: Clock,
              well: "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400",
            },
            {
              label: "High / Urgent",
              val: stats.highUrgent,
              sub: "Priority queue",
              color: "#F59E0B",
              text: "text-amber-600 dark:text-amber-400",
              icon: AlertTriangle,
              well: "bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400",
            },
            {
              label: "Completed",
              val: stats.completed,
              sub: "Cleared tasks",
              color: "#10B981",
              text: "text-emerald-600 dark:text-emerald-400",
              icon: CheckCircle2,
              well: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex flex-col justify-between"
                style={{ borderTopWidth: "2px", borderTopColor: card.color }}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {card.label}
                  </span>
                  <span className={cn("w-6 h-6 rounded flex items-center justify-center shrink-0", card.well)}>
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className={cn("text-2xl font-bold font-mono tabular-nums mt-1.5", card.text)}>
                  {card.val}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{card.sub}</p>
              </div>
            );
          })}

          {/* 5th Card: Completion Progress Ring */}
          <div
            className="col-span-2 lg:col-span-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex items-center justify-between gap-3"
            style={{ borderTopWidth: "2px", borderTopColor: "#7C3AED" }}
          >
            <div className="min-w-0">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                Completion
              </span>
              <p className="text-xl font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400 mt-1">
                {stats.completionPct}%
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                {stats.completed}/{stats.total} done
              </p>
            </div>
            <ErpCircularProgressRing
              pct={stats.completionPct}
              size={52}
              color="#8B5CF6"
            />
          </div>
        </div>

        {/* ── Main Split Layout ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 space-y-4">
            {/* Quick-Add Bar */}
            <form
              onSubmit={handleQuickAdd}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 shadow-2xs space-y-3"
              style={{ borderTopWidth: "2px", borderTopColor: "#4F46E5" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ListChecks className="w-4 h-4" style={{ color: brand }} />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Add Priority To-Do Item
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditorModal({
                      mode: "create",
                      title: "",
                      description: "",
                      category: "FINANCE",
                      priority: "MEDIUM",
                      status: "PENDING",
                      dueDate: todayKey,
                    })
                  }
                  className="text-xs font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: brand }}
                >
                  <Sparkles className="w-3.5 h-3.5" /> Add with Notes
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="e.g., Reconcile IOCL plant payment, File GSTR-3B, Review driver closing..."
                  className="sm:col-span-5 h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                />
                <select
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value)}
                  aria-label="Task category"
                  className="sm:col-span-2 h-9 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                >
                  {PRIORITY_TASK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_META[cat]?.label ?? cat}
                    </option>
                  ))}
                </select>
                <select
                  value={quickPriority}
                  onChange={(e) =>
                    setQuickPriority(e.target.value as PriorityTaskDTO["priority"])
                  }
                  aria-label="Task priority"
                  className="sm:col-span-2 h-9 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                >
                  {PRIORITY_TASK_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {PRIORITY_META[lvl].label}
                    </option>
                  ))}
                </select>
                <CalendarPicker
                  value={quickDueDate}
                  onChange={setQuickDueDate}
                  allowFuture
                  placeholder="Due date"
                  className="sm:col-span-2 w-full"
                />
                <button
                  type="submit"
                  disabled={isPending || !quickTitle.trim()}
                  className="sm:col-span-1 h-9 px-3 rounded-md text-xs font-semibold text-white inline-flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: brand }}
                >
                  {isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span className="sm:hidden">Add</span>
                </button>
              </div>
            </form>

            {/* Filters & Task List Container */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800 flex-wrap">
                    {(
                      [
                        { id: "ALL", label: "All", count: stats.total },
                        { id: "PENDING", label: "Pending", count: stats.pending },
                        { id: "DUE", label: "Due / Overdue", count: stats.dueOrOverdue },
                        { id: "COMPLETED", label: "Completed", count: stats.completed },
                      ] as const
                    ).map((tab) => {
                      const active = statusFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStatusFilter(tab.id)}
                          className={cn(
                            "relative h-7 px-3 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer z-10",
                            active
                              ? "text-white"
                              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="checklistStatusPill"
                              className="absolute inset-0 rounded-md -z-10"
                              style={{ backgroundColor: brand }}
                              transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            />
                          )}
                          <span>{tab.label}</span>
                          <span
                            className={cn(
                              "font-mono text-[10px] px-1 rounded tabular-nums",
                              active
                                ? "bg-white/20 text-white"
                                : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                            )}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {stats.completed > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCompleted}
                      disabled={isPending}
                      className="h-8 px-2.5 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                    >
                      Clear Completed
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-6 relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search tasks by title, note or category..."
                      className="h-8 w-full pl-8 pr-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter by category"
                    className="sm:col-span-2 h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">All Categories</option>
                    {PRIORITY_TASK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat]?.label ?? cat}
                      </option>
                    ))}
                  </select>
                  <select
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    aria-label="Filter by priority"
                    className="sm:col-span-2 h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">All Priorities</option>
                    {PRIORITY_TASK_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {PRIORITY_META[lvl].label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as "priority" | "due" | "newest")}
                    aria-label="Sort tasks"
                    className="sm:col-span-2 h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <option value="priority">Sort: Priority</option>
                    <option value="due">Sort: Due Date</option>
                    <option value="newest">Sort: Newest</option>
                  </select>
                </div>
              </div>

              {/* Tasks Rows */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTasks.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500/80" />
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {tasks.length === 0
                        ? "No checklist tasks created yet. Add your first financial or operational to-do above."
                        : "No tasks match your current filters."}
                    </p>
                  </div>
                ) : (
                  filteredTasks.map((task) => {
                    const pMeta = PRIORITY_META[task.priority];
                    const cMeta = CATEGORY_META[task.category] ?? CATEGORY_META.GENERAL;
                    const dueState = getDueState(task, todayKey);
                    const isDone = task.status === "COMPLETED";
                    const busy = busyTaskId === task.id;
                    return (
                      <div
                        key={task.id}
                        className={cn(
                          "px-4 py-3 flex items-start justify-between gap-3 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30",
                          isDone
                            ? "border-l-2 border-l-emerald-500 bg-slate-50/40 dark:bg-slate-900/30"
                            : pMeta.borderLeft
                        )}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggle(task)}
                            title={isDone ? "Mark as pending" : "Mark as complete"}
                            className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {busy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : isDone ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={cn(
                                  "text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0",
                                  cMeta.badge
                                )}
                              >
                                {cMeta.label}
                              </span>
                              <span
                                className={cn(
                                  "text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0",
                                  pMeta.badge
                                )}
                              >
                                {pMeta.label}
                              </span>
                              {dueState === "overdue" && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30">
                                  <AlertTriangle className="w-2.5 h-2.5" /> Overdue
                                </span>
                              )}
                              {dueState === "today" && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                                  <Clock className="w-2.5 h-2.5" /> Due Today
                                </span>
                              )}
                              {isDone && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
                                  <Check className="w-2.5 h-2.5" /> Completed
                                </span>
                              )}
                            </div>

                            <p
                              className={cn(
                                "text-xs sm:text-[13px] font-semibold",
                                isDone
                                  ? "line-through text-slate-400 dark:text-slate-500"
                                  : "text-slate-900 dark:text-slate-100"
                              )}
                            >
                              {task.title}
                            </p>

                            {task.description && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                                {task.description}
                              </p>
                            )}

                            <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                              {task.dueDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  Due: {formatDate(task.dueDate)}
                                </span>
                              )}
                              {isDone && task.completedAt && (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  Done: {formatDate(task.completedAt)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setEditorModal({
                                mode: "edit",
                                id: task.id,
                                title: task.title,
                                description: task.description ?? "",
                                category: task.category,
                                priority: task.priority,
                                status: task.status,
                                dueDate: toDateInputValue(task.dueDate),
                              })
                            }
                            title="Edit task"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(task)}
                            title="Delete task"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Live Operational Workflows & Finance Hubs */}
          <div className="lg:col-span-4 space-y-4">
            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 shadow-2xs space-y-3"
              style={{ borderTopWidth: "2px", borderTopColor: "#F59E0B" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Live Agency Workflow Queue
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Real-time operational queues synced from DB
                  </p>
                </div>
                <Link
                  href="/admin"
                  className="text-xs font-semibold hover:underline inline-flex items-center gap-0.5"
                  style={{ color: brand }}
                >
                  Dashboard <ArrowUpRight className="w-3 h-3" />
                </Link>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {workflows.map((wf) => {
                  const clear = wf.pending === 0;
                  return (
                    <div
                      key={wf.label}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <Link
                        href={wf.href}
                        className="flex items-center gap-2 min-w-0 hover:underline"
                      >
                        <CheckCircle2
                          className={cn(
                            "w-3.5 h-3.5 shrink-0",
                            clear ? "text-emerald-500" : "text-amber-500"
                          )}
                        />
                        <span
                          className={cn(
                            "truncate font-medium",
                            clear
                              ? "text-slate-400 line-through"
                              : "text-slate-800 dark:text-slate-200"
                          )}
                        >
                          {wf.label}
                        </span>
                      </Link>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={cn(
                            "font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums",
                            clear
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                              : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                          )}
                        >
                          {clear ? "Clear" : `${wf.pending} due`}
                        </span>
                        {!clear && (
                          <button
                            type="button"
                            onClick={() => handleAddWorkflowFollowUp(wf)}
                            title="Pin as Priority To-Do Task"
                            className="inline-flex items-center justify-center w-6 h-6 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 shadow-2xs space-y-3"
              style={{ borderTopWidth: "2px", borderTopColor: "#06B6D4" }}
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Personal Finance Shortcuts
              </h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  {
                    label: "Finance Overview",
                    href: "/admin/accounts/dashboard",
                    icon: LayoutDashboard,
                    color: "text-indigo-600 dark:text-indigo-400",
                  },
                  {
                    label: "Personal Accounts",
                    href: "/admin/accounts",
                    icon: Wallet,
                    color: "text-blue-600 dark:text-blue-400",
                  },
                  {
                    label: "Agency Accounts",
                    href: "/admin/accounts/agency-account",
                    icon: Building2,
                    color: "text-emerald-600 dark:text-emerald-400",
                  },
                  {
                    label: "Fund Transfer",
                    href: "/admin/accounts/transfer",
                    icon: ArrowRightLeft,
                    color: "text-cyan-600 dark:text-cyan-400",
                  },
                  {
                    label: "Tax & ITR",
                    href: "/admin/accounts/tax-summary",
                    icon: Percent,
                    color: "text-violet-600 dark:text-violet-400",
                  },
                  {
                    label: "Approvals Hub",
                    href: "/admin/approvals",
                    icon: ShieldCheck,
                    color: "text-amber-600 dark:text-amber-400",
                  },
                ].map((link) => {
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800/70 font-semibold text-slate-700 dark:text-slate-200 transition"
                    >
                      <Icon className={cn("w-3.5 h-3.5 shrink-0", link.color)} />
                      <span className="truncate">{link.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Create / Edit Task Modal */}
        {editorModal && (
          <Modal
            open={!!editorModal}
            onClose={() => setEditorModal(null)}
            title={editorModal.mode === "create" ? "Create Priority Task" : "Edit Priority Task"}
            size="md"
          >
            <form onSubmit={handleSaveModal} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Task Title *
                </label>
                <input
                  type="text"
                  required
                  value={editorModal.title}
                  onChange={(e) => setEditorModal({ ...editorModal, title: e.target.value })}
                  placeholder="Enter task title..."
                  className="input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Notes / Action Details
                </label>
                <textarea
                  rows={3}
                  value={editorModal.description}
                  onChange={(e) =>
                    setEditorModal({ ...editorModal, description: e.target.value })
                  }
                  placeholder="Optional amounts, account names, references, or follow-up steps..."
                  className="input resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Category
                  </label>
                  <select
                    value={editorModal.category}
                    onChange={(e) =>
                      setEditorModal({ ...editorModal, category: e.target.value })
                    }
                    className="input"
                  >
                    {PRIORITY_TASK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat]?.label ?? cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Priority
                  </label>
                  <select
                    value={editorModal.priority}
                    onChange={(e) =>
                      setEditorModal({
                        ...editorModal,
                        priority: e.target.value as PriorityTaskDTO["priority"],
                      })
                    }
                    className="input"
                  >
                    {PRIORITY_TASK_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {PRIORITY_META[lvl].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Due Date
                  </label>
                  <CalendarPicker
                    value={editorModal.dueDate}
                    onChange={(d) =>
                      setEditorModal({ ...editorModal, dueDate: d })
                    }
                    allowFuture
                    className="w-full"
                    placeholder="Due date"
                  />
                </div>
                {editorModal.mode === "edit" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Status
                    </label>
                    <select
                      value={editorModal.status}
                      onChange={(e) =>
                        setEditorModal({
                          ...editorModal,
                          status: e.target.value as PriorityTaskDTO["status"],
                        })
                      }
                      className="input"
                    >
                      <option value="PENDING">Pending</option>
                      <option value="COMPLETED">Completed</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditorModal(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: brand }}
                >
                  {isPending
                    ? "Saving..."
                    : editorModal.mode === "create"
                    ? "Create Task"
                    : "Save Changes"}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    </MotionConfig>
  );
}
