"use client";

import { useState, useTransition, useMemo } from "react";
import {
  Warehouse,
  Truck,
  MapPin,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  Lock,
  Info,
  ClipboardCheck,
  Clock,
  Eye,
  Send,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Modal } from "@/components/ui/Modal";
import { ExportActions } from "@/components/ui/ExportActions";
import { formatDate, formatDateTime } from "@/lib/utils";
import {
  submitGodownDayEndReport,
  reviewGodownDayEndReport,
} from "@/app/actions/godown-day-end";
import {
  computeLocationSubtotals,
  computeProductVariances,
  type GodownDayEndChecklist,
  type GodownDayEndContextData,
  type GodownDayEndEntryItem,
  type GodownDayEndLocationType,
  type GodownDayEndReportDTO,
} from "@/lib/godown-day-end-types";
import {
  exportGodownDayEndPDF,
  exportGodownDayEndExcel,
} from "@/lib/exports/godown-day-end-export";

interface Props {
  context: GodownDayEndContextData;
  userRole: string;
}

function buildInitialEntries(ctx: GodownDayEndContextData): GodownDayEndEntryItem[] {
  if (ctx.existingReport && ctx.existingReport.entries.length > 0) {
    return ctx.existingReport.entries;
  }
  const rows: GodownDayEndEntryItem[] = [];
  let idx = 1;
  // Default Main Godown rows prefilled cleanly from current system godown counts
  for (const sys of ctx.systemSnapshot) {
    rows.push({
      id: `init_gd_${idx++}`,
      locationType: "GODOWN",
      vehicleId: null,
      locationLabel: "Main Godown",
      productId: sys.productId,
      productName: sys.productName,
      filledQty: sys.godownFilled,
      emptyQty: sys.godownEmpty,
      damagedQty: 0,
      notes: "",
    });
  }
  // If any vehicles currently have cylinders sitting on open trips, add helpful prefilled vehicle rows
  for (const v of ctx.vehicles) {
    if (!v.hasOpenTrip && v.liveFilledOnVehicle === 0 && v.liveEmptyOnVehicle === 0) continue;
    for (const pp of v.perProductOnVehicle) {
      if (pp.filledOnVehicle === 0 && pp.emptyOnVehicle === 0) continue;
      rows.push({
        id: `init_veh_${idx++}`,
        locationType: "VEHICLE",
        vehicleId: v.id,
        locationLabel: v.driverName ? `${v.vehicleNo} (${v.driverName})` : v.vehicleNo,
        productId: pp.productId,
        productName: pp.productName,
        filledQty: pp.filledOnVehicle,
        emptyQty: pp.emptyOnVehicle,
        damagedQty: 0,
        notes: "Currently on delivery vehicle",
      });
    }
  }
  if (rows.length === 0 && ctx.cylinderProducts.length > 0) {
    rows.push({
      id: "init_default_1",
      locationType: "GODOWN",
      vehicleId: null,
      locationLabel: "Main Godown",
      productId: ctx.cylinderProducts[0].id,
      productName: ctx.cylinderProducts[0].name,
      filledQty: 0,
      emptyQty: 0,
      damagedQty: 0,
      notes: "",
    });
  }
  return rows;
}

export function GodownDayEndClient({ context, userRole }: Props) {
  const isReviewer = userRole === "ADMIN" || userRole === "MANAGER";
  const [existingReport, setExistingReport] = useState<GodownDayEndReportDTO | null>(
    context.existingReport
  );
  const [recentReports, setRecentReports] = useState<GodownDayEndReportDTO[]>(
    context.recentReports
  );

  const [entries, setEntries] = useState<GodownDayEndEntryItem[]>(() =>
    buildInitialEntries(context)
  );
  const [checklist, setChecklist] = useState<GodownDayEndChecklist>(
    () =>
      context.existingReport?.checklist ?? {
        valvesChecked: false,
        countVerified: false,
        shuttersLocked: false,
      }
  );
  const [keeperNotes, setKeeperNotes] = useState<string>(
    context.existingReport?.keeperNotes ?? ""
  );
  const [reviewNote, setReviewNote] = useState("");
  const [detailModalReport, setDetailModalReport] = useState<GodownDayEndReportDTO | null>(null);
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState("");

  const isLocked =
    existingReport?.status === "APPROVED" && userRole === "GODOWN_KEEPER";

  const subtotals = useMemo(() => computeLocationSubtotals(entries), [entries]);
  const variances = useMemo(
    () => computeProductVariances(entries, context.systemSnapshot),
    [entries, context.systemSnapshot]
  );

  const systemTotals = useMemo(
    () => ({
      godownFilled: context.systemSnapshot.reduce((s, r) => s + r.godownFilled, 0),
      godownEmpty: context.systemSnapshot.reduce((s, r) => s + r.godownEmpty, 0),
      vehicleFilled: context.systemSnapshot.reduce((s, r) => s + r.vehicleFilled, 0),
      vehicleEmpty: context.systemSnapshot.reduce((s, r) => s + r.vehicleEmpty, 0),
      officeStock: context.systemSnapshot.reduce((s, r) => s + r.officeStock, 0),
      availableFilled: context.systemSnapshot.reduce((s, r) => s + r.availableFilled, 0),
      availableEmpty: context.systemSnapshot.reduce((s, r) => s + r.availableEmpty, 0),
    }),
    [context.systemSnapshot]
  );

  const totalFilledVar = subtotals.totalDeclaredFilled - systemTotals.availableFilled;
  const totalEmptyVar = subtotals.totalDeclaredEmpty - systemTotals.availableEmpty;

  const handleAutoFillFromSystem = () => {
    const fresh: GodownDayEndEntryItem[] = [];
    let n = 1;
    for (const sys of context.systemSnapshot) {
      fresh.push({
        id: `auto_gd_${Date.now()}_${n++}`,
        locationType: "GODOWN",
        vehicleId: null,
        locationLabel: "Main Godown",
        productId: sys.productId,
        productName: sys.productName,
        filledQty: sys.godownFilled,
        emptyQty: sys.godownEmpty,
        damagedQty: 0,
        notes: "",
      });
    }
    for (const v of context.vehicles) {
      for (const pp of v.perProductOnVehicle) {
        if (pp.filledOnVehicle === 0 && pp.emptyOnVehicle === 0) continue;
        fresh.push({
          id: `auto_veh_${Date.now()}_${n++}`,
          locationType: "VEHICLE",
          vehicleId: v.id,
          locationLabel: v.driverName ? `${v.vehicleNo} (${v.driverName})` : v.vehicleNo,
          productId: pp.productId,
          productName: pp.productName,
          filledQty: pp.filledOnVehicle,
          emptyQty: pp.emptyOnVehicle,
          damagedQty: 0,
          notes: "Loaded on delivery vehicle",
        });
      }
    }
    setEntries(fresh);
    toast.info("Pre-filled physical rows from live available cylinder quantities.");
  };

  const handleAddRow = (locationType: GodownDayEndLocationType = "GODOWN") => {
    const firstProd = context.cylinderProducts[0];
    if (!firstProd) return;
    const firstVeh = context.vehicles[0];
    const newRow: GodownDayEndEntryItem = {
      id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      locationType,
      vehicleId: locationType === "VEHICLE" && firstVeh ? firstVeh.id : null,
      locationLabel:
        locationType === "GODOWN"
          ? "Main Godown"
          : locationType === "VEHICLE" && firstVeh
          ? firstVeh.driverName
            ? `${firstVeh.vehicleNo} (${firstVeh.driverName})`
            : firstVeh.vehicleNo
          : "",
      productId: firstProd.id,
      productName: firstProd.name,
      filledQty: 0,
      emptyQty: 0,
      damagedQty: 0,
      notes: "",
    };
    setEntries((prev) => [...prev, newRow]);
  };

  const handleSelectDropdownValue = (rowIndex: number, selectValue: string) => {
    setEntries((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIndex) return row;
        if (selectValue === "GODOWN") {
          return {
            ...row,
            locationType: "GODOWN",
            vehicleId: null,
            locationLabel: "Main Godown",
          };
        }
        if (selectValue === "OTHER") {
          return {
            ...row,
            locationType: "OTHER",
            vehicleId: null,
            locationLabel: row.locationType === "OTHER" ? row.locationLabel : "",
          };
        }
        // Format: VEHICLE:<id>
        const vehId = selectValue.replace("VEHICLE:", "");
        const veh = context.vehicles.find((v) => v.id === vehId);
        return {
          ...row,
          locationType: "VEHICLE",
          vehicleId: vehId,
          locationLabel: veh
            ? veh.driverName
              ? `${veh.vehicleNo} (${veh.driverName})`
              : veh.vehicleNo
            : "Vehicle",
        };
      })
    );
  };

  const updateRowField = (
    rowIndex: number,
    patch: Partial<GodownDayEndEntryItem>
  ) => {
    setEntries((prev) =>
      prev.map((row, idx) => (idx === rowIndex ? { ...row, ...patch } : row))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    for (let i = 0; i < entries.length; i++) {
      if (entries[i].locationType === "OTHER" && !entries[i].locationLabel.trim()) {
        setErrorMsg(`Row #${i + 1}: Please enter a location name for the "Other" option.`);
        return;
      }
    }

    startTransition(async () => {
      const res = await submitGodownDayEndReport({
        dateKey: context.dateKey,
        entries,
        checklist,
        keeperNotes,
      });
      if (res.error) {
        setErrorMsg(res.error);
        toast.error(res.error);
        return;
      }
      if (res.report) {
        setExistingReport(res.report);
        setRecentReports((prev) => {
          const withoutSame = prev.filter((r) => r.id !== res.report!.id);
          return [res.report!, ...withoutSame];
        });
        toast.success(
          "Godown Day End submitted! Synced with Manager & Admin without modifying live inventory."
        );
      }
    });
  };

  const handleReview = (
    reportId: string,
    action: "MANAGER_VERIFY" | "ADMIN_APPROVE" | "CORRECTION_NEEDED"
  ) => {
    startTransition(async () => {
      const res = await reviewGodownDayEndReport({
        reportId,
        action,
        note: reviewNote,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      if (res.report) {
        if (existingReport?.id === res.report.id) {
          setExistingReport(res.report);
        }
        setRecentReports((prev) =>
          prev.map((r) => (r.id === res.report!.id ? res.report! : r))
        );
        if (detailModalReport?.id === res.report.id) {
          setDetailModalReport(res.report);
        }
        setReviewNote("");
        toast.success("Godown Day End status updated cleanly!");
      }
    });
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* ── Non-Mutation Informational Notice & Live Available Cylinders ── */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
              <Warehouse className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Available Cylinder Reference (<span className="font-mono tabular-nums">{formatDate(context.dateKey)}</span>)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Info className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                Informational stock view only — Day End declarations do NOT alter your live Godown Inventory database ledger.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {existingReport ? (
              <StatusBadge status={existingReport.status} />
            ) : (
              <span className="px-2.5 py-1 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                Not Submitted Today
              </span>
            )}
          </div>
        </div>

        <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 border-t-2 border-t-blue-600">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              System Godown Stock
            </p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {systemTotals.godownFilled} <span className="text-xs font-sans font-semibold text-blue-600 dark:text-blue-400">Full</span>
              {" · "}
              {systemTotals.godownEmpty} <span className="text-xs font-sans font-semibold text-amber-600 dark:text-amber-400">Empty</span>
            </p>
          </div>

          <div className="p-3 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 border-t-2 border-t-indigo-600">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              On Delivery Vehicles (Open)
            </p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {systemTotals.vehicleFilled} <span className="text-xs font-sans font-semibold text-indigo-600 dark:text-indigo-400">Full</span>
              {" · "}
              {systemTotals.vehicleEmpty} <span className="text-xs font-sans font-semibold text-amber-600 dark:text-amber-400">Empty</span>
            </p>
          </div>

          <div className="p-3 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 border-t-2 border-t-emerald-600">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Expected Yard + Fleet Total
            </p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {systemTotals.availableFilled} <span className="text-xs font-sans font-semibold text-emerald-600 dark:text-emerald-400">Full</span>
              {" · "}
              {systemTotals.availableEmpty} <span className="text-xs font-sans font-semibold text-amber-600 dark:text-amber-400">Empty</span>
            </p>
          </div>

          <div className="p-3 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 border-t-2 border-t-slate-500">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Office Counter (Reference)
            </p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {systemTotals.officeStock} <span className="text-xs font-sans font-semibold text-slate-500 dark:text-slate-400">Full</span>
            </p>
          </div>
        </div>

        {/* Per-product live mini-strip */}
        {context.systemSnapshot.length > 0 && (
          <div className="px-4 pb-4 flex flex-wrap gap-2">
            {context.systemSnapshot.map((s) => (
              <div
                key={s.productId}
                className="px-2.5 py-1 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs flex items-center gap-2"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-200">{s.productName}:</span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                  Godown {s.godownFilled}F / {s.godownEmpty}E
                </span>
                {(s.vehicleFilled > 0 || s.vehicleEmpty > 0) && (
                  <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400 font-semibold">
                    + Vehicles {s.vehicleFilled}F / {s.vehicleEmpty}E
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Operational Pre-Close Readiness Alerts ── */}
      {(context.readiness.openTripsCount > 0 ||
        context.readiness.unverifiedClosingsCount > 0 ||
        context.readiness.pendingSupplyApprovalsCount > 0) && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-1.5 text-xs text-amber-900 dark:text-amber-100">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Pre-Close Godown Readiness Checks</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-amber-800 dark:text-amber-200">
            {context.readiness.openTripsCount > 0 && (
              <li>
                <strong>{context.readiness.openTripsCount} vehicle(s)</strong> still have unreturned trips today ({context.readiness.openTripVehicles.join(", ")}). Remember to select those vehicles in the dropdown below if cylinders are parked overnight inside them.
              </li>
            )}
            {context.readiness.unverifiedClosingsCount > 0 && (
              <li>
                <strong>{context.readiness.unverifiedClosingsCount} Cylinder Closing submission(s)</strong> are awaiting Godown Keeper verification.
              </li>
            )}
            {context.readiness.pendingSupplyApprovalsCount > 0 && (
              <li>
                <strong>{context.readiness.pendingSupplyApprovalsCount} Supply Vehicle arrival entry(s)</strong> for today are still pending Admin/Manager approval.
              </li>
            )}
          </ul>
        </div>
      )}

      {/* ── Status Feedback Banner if Correction Needed or Approved ── */}
      {existingReport?.status === "CORRECTION_NEEDED" && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Correction Requested</p>
            <p className="mt-0.5 text-amber-800 dark:text-amber-200">
              {existingReport.adminNote || existingReport.managerNote || "Please review the physical counts per location and re-submit."}
            </p>
          </div>
        </div>
      )}

      {existingReport?.status === "APPROVED" && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-xs text-emerald-900 dark:text-emerald-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <p className="font-semibold">Godown Day End Approved &amp; Verified</p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                Submitted by {existingReport.submittedBy.name} · Confirmed{" "}
                {existingReport.adminConfirmedAt ? formatDateTime(existingReport.adminConfirmedAt) : ""}
              </p>
            </div>
          </div>
          <ExportActions
            onExportPDF={() => exportGodownDayEndPDF(existingReport)}
            onExportExcel={() => exportGodownDayEndExcel(existingReport)}
            pdfLabel="Day End PDF"
            excelLabel="Day End Excel"
          />
        </div>
      )}

      {/* ── Physical Stock Declaration Form ── */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden"
      >
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/60">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Physical Cylinder Location Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose Godown, any Delivery Vehicle, or Other location for every batch of cylinders before locking up.
            </p>
          </div>

          {!isLocked && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoFillFromSystem}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-800 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auto-Fill System Stock
              </button>
              <button
                type="button"
                onClick={() => handleAddRow("VEHICLE")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800 transition cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                + Vehicle Stock
              </button>
              <button
                type="button"
                onClick={() => handleAddRow("OTHER")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 border border-purple-200 dark:border-purple-800 transition cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                + Other Location
              </button>
              <button
                type="button"
                onClick={() => handleAddRow("GODOWN")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="m-4 p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Entry Rows */}
        <div className="p-4 space-y-3">
          {entries.map((row, idx) => {
            const dropdownVal =
              row.locationType === "GODOWN"
                ? "GODOWN"
                : row.locationType === "OTHER"
                ? "OTHER"
                : row.vehicleId
                ? `VEHICLE:${row.vehicleId}`
                : "GODOWN";

            const selectedVeh =
              row.locationType === "VEHICLE" && row.vehicleId
                ? context.vehicles.find((v) => v.id === row.vehicleId)
                : null;

            return (
              <div
                key={row.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start"
              >
                {/* Location Dropdown + Custom Input */}
                <div className="lg:col-span-4 space-y-1.5">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Cylinder Location #{idx + 1}
                  </label>
                  <select
                    disabled={isLocked || isPending}
                    value={dropdownVal}
                    onChange={(e) => handleSelectDropdownValue(idx, e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                  >
                    <option value="GODOWN">Main Godown (Warehouse)</option>
                    {context.vehicles.length > 0 && (
                      <optgroup label="Delivery Vehicles">
                        {context.vehicles.map((v) => (
                          <option key={v.id} value={`VEHICLE:${v.id}`}>
                            Vehicle: {v.vehicleNo} — {v.vehicleName}
                            {v.driverName ? ` (${v.driverName})` : ""}
                            {v.liveFilledOnVehicle > 0 || v.liveEmptyOnVehicle > 0
                              ? ` [Live: ${v.liveFilledOnVehicle}F / ${v.liveEmptyOnVehicle}E]`
                              : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <option value="OTHER">Other Location (Custom)</option>
                  </select>

                  {row.locationType === "OTHER" && (
                    <input
                      type="text"
                      required
                      disabled={isLocked || isPending}
                      value={row.locationLabel}
                      onChange={(e) =>
                        updateRowField(idx, { locationLabel: e.target.value })
                      }
                      placeholder="Specify location (e.g. Repair Area, Plant Transit, Yard Shed) *"
                      className="w-full px-3 py-1.5 rounded-md border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20"
                    />
                  )}

                  {selectedVeh && (selectedVeh.liveFilledOnVehicle > 0 || selectedVeh.liveEmptyOnVehicle > 0) && (
                    <p className="font-mono tabular-nums text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                      System open-trip hint: {selectedVeh.liveFilledOnVehicle} Full / {selectedVeh.liveEmptyOnVehicle} Empty
                    </p>
                  )}
                </div>

                {/* Cylinder Product */}
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Cylinder Type
                  </label>
                  <select
                    disabled={isLocked || isPending}
                    value={row.productId}
                    onChange={(e) => {
                      const prod = context.cylinderProducts.find(
                        (p) => p.id === e.target.value
                      );
                      updateRowField(idx, {
                        productId: e.target.value,
                        productName: prod?.name || "Cylinder",
                      });
                    }}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                  >
                    {context.cylinderProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Full Qty */}
                <div className="lg:col-span-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1.5">
                    Full
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked || isPending}
                    value={row.filledQty}
                    onChange={(e) =>
                      updateRowField(idx, {
                        filledQty: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="w-full px-2 py-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30 font-mono tabular-nums text-xs font-bold text-emerald-900 dark:text-emerald-200 text-center focus:outline-none focus:border-emerald-500 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                  />
                </div>

                {/* Empty Qty */}
                <div className="lg:col-span-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1.5">
                    Empty
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked || isPending}
                    value={row.emptyQty}
                    onChange={(e) =>
                      updateRowField(idx, {
                        emptyQty: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="w-full px-2 py-2 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/30 font-mono tabular-nums text-xs font-bold text-amber-900 dark:text-amber-200 text-center focus:outline-none focus:border-amber-500 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                  />
                </div>

                {/* Damaged Qty */}
                <div className="lg:col-span-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400 mb-1.5">
                    Damaged
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked || isPending}
                    value={row.damagedQty}
                    onChange={(e) =>
                      updateRowField(idx, {
                        damagedQty: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="w-full px-2 py-2 rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50/30 dark:bg-rose-950/30 font-mono tabular-nums text-xs font-bold text-rose-900 dark:text-rose-200 text-center focus:outline-none focus:border-rose-500 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                  />
                </div>

                {/* Row Note + Delete */}
                <div className="lg:col-span-3 flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Row Notes
                    </label>
                    <input
                      type="text"
                      disabled={isLocked || isPending}
                      value={row.notes || ""}
                      onChange={(e) => updateRowField(idx, { notes: e.target.value })}
                      placeholder="Optional note..."
                      className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
                  {!isLocked && entries.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEntries((prev) => prev.filter((_, i) => i !== idx))
                      }
                      title="Remove Row"
                      className="p-2 rounded-md border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Live Totals & Variance Comparison ── */}
        <div className="px-4 py-4 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-semibold uppercase text-slate-400">Main Godown Declared</p>
              <p className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white mt-1">
                {subtotals.godownFilledTotal} Full · {subtotals.godownEmptyTotal} Empty
              </p>
            </div>
            <div className="p-3 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-semibold uppercase text-slate-400">In Vehicles Declared</p>
              <p className="font-mono tabular-nums text-sm font-bold text-indigo-700 dark:text-indigo-400 mt-1">
                {subtotals.vehicleFilledTotal} Full · {subtotals.vehicleEmptyTotal} Empty
              </p>
            </div>
            <div className="p-3 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-semibold uppercase text-slate-400">Other Locations Declared</p>
              <p className="font-mono tabular-nums text-sm font-bold text-purple-700 dark:text-purple-400 mt-1">
                {subtotals.otherFilledTotal} Full · {subtotals.otherEmptyTotal} Empty
              </p>
            </div>
            <div
              className={`p-3 rounded-lg border ${
                totalFilledVar === 0 && totalEmptyVar === 0
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
                  : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800"
              }`}
            >
              <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Variance vs System Available
              </p>
              <p className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                Full:{" "}
                <span className={totalFilledVar === 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>
                  {totalFilledVar === 0
                    ? "Matched"
                    : totalFilledVar > 0
                    ? `+${totalFilledVar}`
                    : totalFilledVar}
                </span>
                {" | "}Empty:{" "}
                <span className={totalEmptyVar === 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>
                  {totalEmptyVar === 0
                    ? "Matched"
                    : totalEmptyVar > 0
                    ? `+${totalEmptyVar}`
                    : totalEmptyVar}
                </span>
              </p>
            </div>
          </div>

          {/* Product-wise Reconciliation Table */}
          {variances.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                    <th className="px-3.5 py-2.5">Cylinder Type</th>
                    <th className="px-3 py-2.5 text-right">Godown (F/E)</th>
                    <th className="px-3 py-2.5 text-right">Vehicles (F/E)</th>
                    <th className="px-3 py-2.5 text-right">Other (F/E)</th>
                    <th className="px-3 py-2.5 text-right">Declared Total (F/E)</th>
                    <th className="px-3 py-2.5 text-right">System Expected (F/E)</th>
                    <th className="px-3 py-2.5 text-right">Damaged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {variances.map((v) => (
                    <tr key={v.productId} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="px-3.5 py-2 font-semibold text-slate-900 dark:text-white">{v.productName}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {v.godownDeclaredFilled} / {v.godownDeclaredEmpty}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                        {v.vehicleDeclaredFilled} / {v.vehicleDeclaredEmpty}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-purple-700 dark:text-purple-400">
                        {v.otherDeclaredFilled} / {v.otherDeclaredEmpty}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {v.declaredFilled} / {v.declaredEmpty}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <span>{v.systemAvailableFilled} / {v.systemAvailableEmpty}</span>
                        {(v.filledVariance !== 0 || v.emptyVariance !== 0) && (
                          <span className="ml-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            ({v.filledVariance >= 0 ? `+${v.filledVariance}` : v.filledVariance}F,{" "}
                            {v.emptyVariance >= 0 ? `+${v.emptyVariance}` : v.emptyVariance}E)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold">
                        {v.declaredDamaged}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Closing Safety Checklist & Notes ── */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              Pre-Close Safety &amp; Lock Checklist
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: "valvesChecked" as const, label: "All cylinder valves & safety caps checked" },
                { key: "countVerified" as const, label: "Physical count verified (Godown + Vehicles)" },
                { key: "shuttersLocked" as const, label: "Godown shutters, yard & keys secured" },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
                >
                  <input
                    type="checkbox"
                    disabled={isLocked || isPending}
                    checked={Boolean(checklist[item.key])}
                    onChange={(e) =>
                      setChecklist((prev) => ({
                        ...prev,
                        [item.key]: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Godown Keeper Day-End Remarks / Variance Explanation
            </label>
            <textarea
              rows={2}
              disabled={isLocked || isPending}
              value={keeperNotes}
              onChange={(e) => setKeeperNotes(e.target.value)}
              placeholder="Explain any vehicle parked overnight with cylinders, damaged cylinders, or stock difference..."
              className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>

          {/* Submit / Review Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              {existingReport ? (
                <>
                  <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>
                    Last submitted by <b className="text-slate-800 dark:text-slate-200">{existingReport.submittedBy.name}</b> at{" "}
                    <span className="font-mono tabular-nums">{formatDateTime(existingReport.submittedAt)}</span>
                  </span>
                </>
              ) : (
                <span>Ready to submit today&apos;s Day End stock count to Manager &amp; Admin.</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {existingReport && (
                <ExportActions
                  onExportPDF={() => exportGodownDayEndPDF(existingReport)}
                  onExportExcel={() => exportGodownDayEndExcel(existingReport)}
                  pdfLabel="PDF"
                  excelLabel="Excel"
                />
              )}
              {!isLocked && (
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isPending
                    ? "Submitting..."
                    : existingReport
                    ? "Update Day End Report"
                    : "Submit Godown Day End"}
                </button>
              )}
            </div>
          </div>

          {/* Inline Manager/Admin Review Controls when viewing an existing report */}
          {isReviewer && existingReport && existingReport.status !== "APPROVED" && (
            <div className="p-4 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 space-y-3">
              <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                Manager / Admin Review ({existingReport.status})
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Optional verification or correction note for Godown Keeper..."
                  className="flex-1 px-3 py-2 rounded-md border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-blue-600"
                />
                <div className="flex flex-wrap gap-2">
                  {userRole === "MANAGER" && existingReport.status === "PENDING" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleReview(existingReport.id, "MANAGER_VERIFY")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify (Manager)
                    </button>
                  )}
                  {userRole === "ADMIN" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleReview(existingReport.id, "ADMIN_APPROVE")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Final Approve (Admin)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleReview(existingReport.id, "CORRECTION_NEEDED")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Correction Needed
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </form>

      {/* ── Recent Godown Day End History ── */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Godown Day End Submissions</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Audit trail synced across Godown Keeper, Manager &amp; Admin</p>
          </div>
          <span className="font-mono tabular-nums text-xs font-semibold text-slate-500 dark:text-slate-400">{recentReports.length} records</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px]">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Submitted By</th>
                <th className="px-4 py-2.5 text-right">Godown (F/E)</th>
                <th className="px-4 py-2.5 text-right">Vehicles (F/E)</th>
                <th className="px-4 py-2.5 text-right">Other (F/E)</th>
                <th className="px-4 py-2.5 text-right">Declared Total (F/E)</th>
                <th className="px-4 py-2.5 text-right">System Var. (F/E)</th>
                <th className="px-4 py-2.5 text-center">Status</th>
                <th className="px-4 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentReports.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-400">
                    No Godown Day End reports submitted yet.
                  </td>
                </tr>
              ) : (
                recentReports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                    <td className="px-4 py-2.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{formatDate(r.dateKey)}</td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{r.submittedBy.name}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {r.godownFilledTotal} / {r.godownEmptyTotal}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                      {r.vehicleFilledTotal} / {r.vehicleEmptyTotal}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-purple-700 dark:text-purple-400">
                      {r.otherFilledTotal} / {r.otherEmptyTotal}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {r.totalDeclaredFilled} / {r.totalDeclaredEmpty}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {r.filledVariance === 0 && r.emptyVariance === 0 ? (
                        <span className="text-emerald-700 dark:text-emerald-400">Matched</span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400">
                          {r.filledVariance >= 0 ? `+${r.filledVariance}` : r.filledVariance}F,{" "}
                          {r.emptyVariance >= 0 ? `+${r.emptyVariance}` : r.emptyVariance}E
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => setDetailModalReport(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800 font-semibold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Detail Modal ── */}
      <Modal
        open={!!detailModalReport}
        onClose={() => setDetailModalReport(null)}
        title={`Godown Day End — ${detailModalReport ? formatDate(detailModalReport.dateKey) : ""}`}
        size="xl"
      >
        {detailModalReport && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/70 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Submitted by {detailModalReport.submittedBy.name} ·{" "}
                  <span className="font-mono tabular-nums">{formatDateTime(detailModalReport.submittedAt)}</span>
                </p>
                {detailModalReport.keeperNotes && (
                  <p className="text-slate-600 dark:text-slate-300 mt-1">Note: {detailModalReport.keeperNotes}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={detailModalReport.status} />
                <ExportActions
                  onExportPDF={() => exportGodownDayEndPDF(detailModalReport)}
                  onExportExcel={() => exportGodownDayEndExcel(detailModalReport)}
                  pdfLabel="PDF"
                  excelLabel="Excel"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px]">
                    <th className="px-3.5 py-2.5">Type</th>
                    <th className="px-3.5 py-2.5">Location</th>
                    <th className="px-3.5 py-2.5">Cylinder</th>
                    <th className="px-3.5 py-2.5 text-right">Full</th>
                    <th className="px-3.5 py-2.5 text-right">Empty</th>
                    <th className="px-3.5 py-2.5 text-right">Damaged</th>
                    <th className="px-3.5 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detailModalReport.entries.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3.5 py-2 font-semibold text-slate-800 dark:text-slate-200">{e.locationType}</td>
                      <td className="px-3.5 py-2 font-medium text-slate-800 dark:text-slate-200">{e.locationLabel}</td>
                      <td className="px-3.5 py-2 text-slate-700 dark:text-slate-300">{e.productName}</td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">{e.filledQty}</td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">{e.emptyQty}</td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">{e.damagedQty}</td>
                      <td className="px-3.5 py-2 text-slate-500 dark:text-slate-400">{e.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {isReviewer && detailModalReport.status !== "APPROVED" && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <input
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Optional verification / correction note..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-blue-600"
                />
                {userRole === "MANAGER" && detailModalReport.status === "PENDING" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleReview(detailModalReport.id, "MANAGER_VERIFY")}
                    className="px-3.5 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 cursor-pointer"
                  >
                    Verify (Manager)
                  </button>
                )}
                {userRole === "ADMIN" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleReview(detailModalReport.id, "ADMIN_APPROVE")}
                    className="px-3.5 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                  >
                    Final Approve (Admin)
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleReview(detailModalReport.id, "CORRECTION_NEEDED")}
                  className="px-3.5 py-2 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
                >
                  Correction Needed
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

