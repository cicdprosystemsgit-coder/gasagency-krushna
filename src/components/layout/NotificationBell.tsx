"use client";

import { useState, useEffect, useTransition, useRef, useCallback } from "react";
import {
  Bell,
  X,
  Check,
  CheckCheck,
  ExternalLink,
  Volume2,
  VolumeX,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  addDays,
  subDays,
  format,
  parseISO,
  isValid,
} from "date-fns";
import {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "@/app/actions/notifications";
import { useNotificationSound } from "@/hooks/useNotificationSound";
import { CalendarPicker } from "@/components/ui/CalendarPicker";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  link: string | null;
  createdAt: Date | string;
};

const TYPE_ICONS: Record<string, { bg: string; color: string; label: string }> = {
  LEAVE_REQUEST:                  { bg: "#EFF6FF", color: "#2563EB", label: "Leave" },
  SECURITY_ALERT:                 { bg: "#FEF2F2", color: "#DC2626", label: "Security" },
  LEAVE_APPROVED:                 { bg: "#F0FDF4", color: "#16A34A", label: "Leave" },
  LEAVE_REJECTED:                 { bg: "#FEF2F2", color: "#DC2626", label: "Leave" },
  SALARY_REQUEST:                 { bg: "#FFFBEB", color: "#D97706", label: "Salary" },
  SALARY_APPROVED:                { bg: "#F0FDF4", color: "#16A34A", label: "Salary" },
  SALARY_REJECTED:                { bg: "#FEF2F2", color: "#DC2626", label: "Salary" },
  DELIVERY_REQUEST:               { bg: "#EFF6FF", color: "#2563EB", label: "Delivery" },
  DELIVERY_APPROVED:              { bg: "#F0FDF4", color: "#16A34A", label: "Delivery" },
  DELIVERY_REJECTED:              { bg: "#FEF2F2", color: "#DC2626", label: "Delivery" },
  DELIVERY_FULFILLED:             { bg: "#ECFDF5", color: "#059669", label: "Loaded" },
  EXPENSE_REQUEST:                { bg: "#FFF7ED", color: "#EA580C", label: "Expense" },
  EXPENSE_APPROVED:               { bg: "#F0FDF4", color: "#16A34A", label: "Expense" },
  EXPENSE_REJECTED:               { bg: "#FEF2F2", color: "#DC2626", label: "Expense" },
  ATTENDANCE_REGULARIZATION:      { bg: "#F5F3FF", color: "#7C3AED", label: "Attendance" },
  ATTENDANCE_REGULARIZATION_STATUS: { bg: "#F0FDF4", color: "#16A34A", label: "Attendance" },
  LOW_STOCK:                      { bg: "#FFF7ED", color: "#EA580C", label: "Stock" },
  VEHICLE_RENEWAL:                { bg: "#FEF2F2", color: "#DC2626", label: "Renewal" },
  DAILY_SUMMARY:                  { bg: "#F5F3FF", color: "#7C3AED", label: "Summary" },
  DAILY_SUMMARY_REVIEWED:         { bg: "#F0FDF4", color: "#16A34A", label: "Summary" },
  COMPLAINT_RAISED:               { bg: "#FEF2F2", color: "#DC2626", label: "Complaint" },
  COMPLAINT_RESOLVED:             { bg: "#F0FDF4", color: "#16A34A", label: "Complaint" },
  PAYMENT_RECEIVED:               { bg: "#F0FDF4", color: "#16A34A", label: "Payment" },
  SYSTEM_WELCOME:                 { bg: "#ECFDF5", color: "#059669", label: "System" },
};

function getClientTodayKey(): string {
  return format(new Date(), "yyyy-MM-dd");
}

function formatMessageTime(date: Date | string): string {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return format(d, "hh:mm a");
}

function formatDateBanner(dateKey: string): string {
  const parsed = parseISO(dateKey);
  return isValid(parsed) ? format(parsed, "dd MMM yyyy") : dateKey;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [todayKey, setTodayKey] = useState<string>(() => getClientTodayKey());
  const [selectedDate, setSelectedDate] = useState<string>(() => getClientTodayKey());
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [bellHighlight, setBellHighlight] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { isMuted, toggleMute } = useNotificationSound();
  const router = useRouter();

  const selectedDateRef = useRef(selectedDate);
  const todayKeyRef = useRef(todayKey);

  const loadDate = useCallback((targetDate?: string) => {
    startTransition(async () => {
      const res = await getMyNotifications(targetDate);
      const nextTodayKey = res.todayDateKey || getClientTodayKey();
      const activeKey = res.dateKey || targetDate || nextTodayKey;
      todayKeyRef.current = nextTodayKey;
      selectedDateRef.current = activeKey;
      setTodayKey(nextTodayKey);
      setSelectedDate(activeKey);
      setNotifications(res.notifications as Notification[]);
      setUnreadCount(res.todayUnreadCount);
    });
  }, []);

  useEffect(() => {
    loadDate();

    const onUpdated = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          notifications?: Notification[];
          unreadCount: number;
          todayDateKey?: string;
        }>
      ).detail;
      if (!detail) return;
      if (detail.todayDateKey) {
        todayKeyRef.current = detail.todayDateKey;
        setTodayKey(detail.todayDateKey);
      }
      if (typeof detail.unreadCount === "number") {
        setUnreadCount(detail.unreadCount);
      }
      const activeToday = detail.todayDateKey || todayKeyRef.current;
      if (
        Array.isArray(detail.notifications) &&
        selectedDateRef.current === activeToday
      ) {
        setNotifications(detail.notifications);
      }
    };

    const onRead = (e: Event) => {
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (!id) return;
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    };

    const onOpenDrawer = () => {
      const currentToday = getClientTodayKey();
      selectedDateRef.current = currentToday;
      setSelectedDate(currentToday);
      setFilter("all");
      setOpen(true);
      loadDate(currentToday);
    };

    let highlightTimer: ReturnType<typeof setTimeout> | null = null;
    const onNewArrival = (e: Event) => {
      const ids = (e as CustomEvent<{ ids?: string[] }>).detail?.ids ?? [];
      if (ids.length > 0) {
        setHighlightedIds((prev) => new Set([...prev, ...ids]));
      }
      setBellHighlight(true);
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => {
        setBellHighlight(false);
      }, 3500);
    };

    window.addEventListener("ga:notifications-updated", onUpdated);
    window.addEventListener("ga:notification-read", onRead);
    window.addEventListener("ga:open-notifications", onOpenDrawer);
    window.addEventListener("ga:new-notification-arrived", onNewArrival);

    return () => {
      window.removeEventListener("ga:notifications-updated", onUpdated);
      window.removeEventListener("ga:notification-read", onRead);
      window.removeEventListener("ga:open-notifications", onOpenDrawer);
      window.removeEventListener("ga:new-notification-arrived", onNewArrival);
      if (highlightTimer) clearTimeout(highlightTimer);
    };
  }, [loadDate]);

  // Lock background page scroll on mobile/desktop when drawer is open & close on Escape
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleDateChange = (nextDate: string) => {
    const target = nextDate || todayKey;
    selectedDateRef.current = target;
    setSelectedDate(target);
    loadDate(target);
  };

  const handlePrevDay = () => {
    const parsed = parseISO(selectedDate);
    const base = isValid(parsed) ? parsed : new Date();
    handleDateChange(format(subDays(base, 1), "yyyy-MM-dd"));
  };

  const handleNextDay = () => {
    if (selectedDate >= todayKey) return;
    const parsed = parseISO(selectedDate);
    const base = isValid(parsed) ? parsed : new Date();
    const next = format(addDays(base, 1), "yyyy-MM-dd");
    handleDateChange(next > todayKey ? todayKey : next);
  };

  const handleToday = () => {
    handleDateChange(todayKey);
  };

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    if (selectedDate === todayKey) {
      const nextCount = Math.max(0, unreadCount - 1);
      setUnreadCount(nextCount);
      window.dispatchEvent(
        new CustomEvent("ga:notifications-updated", {
          detail: { unreadCount: nextCount },
        })
      );
    }
    setHighlightedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead(selectedDate);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    if (selectedDate === todayKey) {
      setUnreadCount(0);
      window.dispatchEvent(
        new CustomEvent("ga:notifications-updated", {
          detail: { unreadCount: 0 },
        })
      );
    }
    setHighlightedIds(new Set());
  };

  const handleToggle = () => {
    const nextState = !open;
    setOpen(nextState);
    setBellHighlight(false);
    if (nextState) {
      const currentToday = getClientTodayKey();
      selectedDateRef.current = currentToday;
      setSelectedDate(currentToday);
      setFilter("all");
      loadDate(currentToday);
    }
  };

  const handleNotificationClick = (n: Notification) => {
    if (!n.isRead) {
      void handleMarkRead(n.id);
    }
    if (n.link) {
      setOpen(false);
      router.push(n.link);
    }
  };

  const isSelectedToday = selectedDate === todayKey;
  const dayUnreadCount = notifications.filter((n) => !n.isRead).length;
  const visibleNotifications =
    filter === "unread"
      ? notifications.filter((n) => !n.isRead)
      : notifications;

  return (
    <div className="relative">
      {/* Navbar Bell Trigger */}
      <motion.button
        id="notification-bell-btn"
        type="button"
        onClick={handleToggle}
        animate={
          bellHighlight
            ? { scale: [1, 1.18, 0.95, 1.1, 1], rotate: [0, -12, 12, -6, 0] }
            : { scale: 1, rotate: 0 }
        }
        transition={{ duration: 0.6 }}
        className={`relative flex items-center justify-center w-8 h-8 rounded-md transition-colors cursor-pointer touch-manipulation active:scale-95 ${
          bellHighlight
            ? "bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 ring-2 ring-blue-500/40"
            : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
        }`}
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4" />
        <AnimatePresence>
          {unreadCount > 0 && (
            <motion.span
              key={unreadCount}
              initial={{ scale: 0.5 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 20 }}
              className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold font-mono tabular-nums text-white flex items-center justify-center bg-rose-600 shadow-xs"
              style={{ transform: "translate(25%, -25%)" }}
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      {/* Slide-Over Drawer (Desktop) & Full-Screen Panel (Mobile) */}
      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[55] bg-slate-950/50 backdrop-blur-[2px]"
              onClick={() => setOpen(false)}
            />

            {/* Drawer */}
            <motion.aside
              data-readonly="allow"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="fixed inset-0 sm:inset-y-0 sm:right-0 sm:left-auto sm:w-[420px] z-[60] flex flex-col bg-white dark:bg-[#0F172A] sm:border-l border-slate-200 dark:border-slate-800 shadow-2xl"
              style={{
                paddingTop: "var(--safe-area-top, 0px)",
                paddingBottom: "var(--safe-area-bottom, 0px)",
              }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                        Notifications
                      </p>
                      {unreadCount > 0 && (
                        <span className="text-[10px] font-bold font-mono tabular-nums px-1.5 py-0.5 rounded-md text-white bg-rose-600">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {isSelectedToday
                        ? "Showing today's agency alerts"
                        : `Archive · ${formatDateBanner(selectedDate)}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {/* Sound Mute/Unmute Toggle */}
                  <button
                    type="button"
                    onClick={toggleMute}
                    title={
                      isMuted
                        ? "Unmute notification sound"
                        : "Mute notification sound"
                    }
                    aria-label={
                      isMuted
                        ? "Unmute notification sound"
                        : "Mute notification sound"
                    }
                    className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-1.5 rounded-md border transition-colors cursor-pointer touch-manipulation ${
                      isMuted
                        ? "border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        : "border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                    }`}
                  >
                    {isMuted ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span className="text-[11px]">
                      {isMuted ? "Muted" : "Sound"}
                    </span>
                  </button>

                  {dayUnreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors px-2 py-1.5 rounded-md cursor-pointer touch-manipulation"
                      title="Mark all as read"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span className="hidden xs:inline">All read</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-center w-8 h-8 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer touch-manipulation"
                    aria-label="Close notifications"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Calendar Date Filter Bar */}
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 shrink-0">
                <div className="inline-flex items-center h-8 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md p-0.5 min-w-0">
                  <button
                    type="button"
                    onClick={handlePrevDay}
                    aria-label="Previous day"
                    className="h-7 w-7 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-600 dark:text-slate-300 transition-colors cursor-pointer flex items-center justify-center shrink-0"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  <CalendarPicker
                    value={selectedDate}
                    onChange={handleDateChange}
                    align="left"
                    clearable={false}
                    buttonClassName="h-7 border-0 shadow-none bg-transparent dark:bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 rounded px-2 min-w-[132px] text-xs font-mono tabular-nums focus:ring-0"
                  />

                  <button
                    type="button"
                    onClick={handleNextDay}
                    disabled={isSelectedToday}
                    aria-label="Next day"
                    className="h-7 w-7 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shrink-0"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                  )}
                  <button
                    type="button"
                    onClick={handleToday}
                    className={`h-8 px-2.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      isSelectedToday
                        ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60"
                        : "bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    Today
                  </button>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-[#0F172A] shrink-0">
                <div className="inline-flex gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer touch-manipulation ${
                      filter === "all"
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    All (<span className="font-mono tabular-nums">{notifications.length}</span>)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter("unread")}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer touch-manipulation ${
                      filter === "unread"
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    Unread (<span className="font-mono tabular-nums">{dayUnreadCount}</span>)
                  </button>
                </div>

                <span className="inline-flex items-center gap-1 text-[11px] font-medium font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <CalendarDays className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                  {isSelectedToday ? "Today" : formatDateBanner(selectedDate)}
                </span>
              </div>

              {/* Notification List */}
              <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleNotifications.length === 0 ? (
                  <div className="px-4 py-16 text-center">
                    <Bell className="w-9 h-9 mx-auto mb-3 text-slate-300 dark:text-slate-700" />
                    <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                      {filter === "unread"
                        ? isSelectedToday
                          ? "All today's alerts read!"
                          : `No unread messages on ${formatDateBanner(selectedDate)}`
                        : isSelectedToday
                        ? "No notifications for today"
                        : `No notifications on ${formatDateBanner(selectedDate)}`}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                      {isSelectedToday
                        ? "New alerts for today will appear here automatically."
                        : "Select another date in the calendar or return to Today."}
                    </p>
                    {!isSelectedToday && (
                      <button
                        type="button"
                        onClick={handleToday}
                        className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer"
                      >
                        Go to Today
                      </button>
                    )}
                  </div>
                ) : (
                  visibleNotifications.map((n) => {
                    const meta = TYPE_ICONS[n.type] ?? {
                      bg: "#F4F4F5",
                      color: "#71717A",
                      label: n.type,
                    };
                    const isNewlyHighlighted = highlightedIds.has(n.id);

                    return (
                      <motion.div
                        key={n.id}
                        layout
                        initial={
                          isNewlyHighlighted
                            ? { opacity: 0, x: -24, backgroundColor: "rgba(37, 99, 235, 0.14)" }
                            : false
                        }
                        animate={{
                          opacity: 1,
                          x: 0,
                          backgroundColor: isNewlyHighlighted
                            ? "rgba(37, 99, 235, 0.08)"
                            : "rgba(0, 0, 0, 0)",
                        }}
                        transition={{ duration: 0.45, ease: "easeOut" }}
                        onClick={() => handleNotificationClick(n)}
                        className={`relative flex items-start gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 active:bg-slate-100 dark:active:bg-slate-800 transition-colors group touch-manipulation ${
                          n.link ? "cursor-pointer" : ""
                        } ${
                          !n.isRead ? "bg-blue-50/40 dark:bg-blue-950/20" : ""
                        }`}
                      >
                        {/* Left accent bar for highlighted/unread items */}
                        {!n.isRead && (
                          <span
                            className={`absolute left-0 top-2 bottom-2 w-1 rounded-r-full ${
                              isNewlyHighlighted
                                ? "bg-emerald-500 animate-pulse"
                                : "bg-blue-600"
                            }`}
                          />
                        )}

                        {/* Icon */}
                        <div
                          className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 mt-0.5 text-[11px] font-bold"
                          style={{ background: meta.bg, color: meta.color }}
                        >
                          {meta.label.charAt(0)}
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                              style={{ background: meta.bg, color: meta.color }}
                            >
                              {meta.label}
                            </span>
                            {isNewlyHighlighted && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                <Sparkles className="w-2.5 h-2.5" /> New
                              </span>
                            )}
                            <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                              {formatMessageTime(n.createdAt)}
                            </span>
                          </div>
                          <p
                            className={`text-[13px] leading-snug mt-1 text-slate-900 dark:text-slate-100 ${
                              n.isRead ? "font-normal" : "font-semibold"
                            }`}
                          >
                            {n.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                            {n.body}
                          </p>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                          {n.link && (
                            <Link
                              href={n.link}
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpen(false);
                                if (!n.isRead) void handleMarkRead(n.id);
                              }}
                              className="flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors touch-manipulation"
                              title="Go to page"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          )}
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMarkRead(n.id);
                              }}
                              className="flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer touch-manipulation"
                              title="Mark as read"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-2.5 text-center border-t border-slate-100 dark:border-slate-800 shrink-0 bg-slate-50/60 dark:bg-slate-900/40">
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {notifications.length}{" "}
                  {notifications.length === 1 ? "message" : "messages"} ·{" "}
                  {isSelectedToday
                    ? `Today (${formatDateBanner(selectedDate)})`
                    : formatDateBanner(selectedDate)}
                </p>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
