"use client";

import { useState } from "react";
import { CheckSquare, Plus, Trash2, CheckCircle2 } from "lucide-react";
import {
  CYLINDER_FLOW_OPTIONS,
  computeItemVariances,
  getCylinderFlowMeta,
  type CylinderClosingItemDTO,
  type CylinderClosingStatusType,
  type CylinderFlowTypeValue,
} from "@/lib/cylinder-closing-helpers";

export type CylinderClosingTableMode =
  | "DELIVERY_BOY"
  | "GODOWN_VERIFY"
  | "STAFF_EDIT"
  | "READONLY";

interface ProductOption {
  id: string;
  name: string;
  isCylinder?: boolean;
}

interface CylinderClosingItemsTableProps {
  items: CylinderClosingItemDTO[];
  status: CylinderClosingStatusType | string;
  mode: CylinderClosingTableMode;
  products?: ProductOption[];
  onChange?: (updated: CylinderClosingItemDTO[]) => void;
}

export function CylinderClosingItemsTable({
  items,
  status,
  mode,
  products = [],
  onChange,
}: CylinderClosingItemsTableProps) {
  const [showAddRow, setShowAddRow] = useState(false);
  const [newProductId, setNewProductId] = useState("");
  const isEditable = mode !== "READONLY" && typeof onChange === "function";

  const updateItem = (index: number, patch: Partial<CylinderClosingItemDTO>) => {
    if (!onChange) return;
    onChange(items.map((it, idx) => (idx === index ? { ...it, ...patch } : it)));
  };

  const removeItem = (index: number) => {
    if (!onChange) return;
    onChange(items.filter((_, idx) => idx !== index));
  };

  const markAllVerified = () => {
    if (!onChange) return;
    const allChecked = items.every((it) => it.isVerifiedByGodown);
    onChange(items.map((it) => ({ ...it, isVerifiedByGodown: !allChecked })));
  };

  const handleAddOtherProduct = () => {
    if (!onChange || !newProductId) return;
    const prod = products.find((p) => p.id === newProductId);
    if (!prod) return;

    const added: CylinderClosingItemDTO = {
      productId: prod.id,
      productName: prod.name,
      loadedQty: 0,
      deliveredQty: 0,
      pendingQty: 0,
      expectedEmptyQty: 0,
      filledReturnQty: 0,
      emptyReturnQty: 1,
      damagedQty: 0,
      flowType: "SWAPPED_PRODUCT",
      itemNotes: "",
      verifiedFilledQty: 0,
      verifiedEmptyQty: 1,
      verifiedDamagedQty: 0,
      isVerifiedByGodown: mode === "GODOWN_VERIFY" ? false : true,
      godownItemNotes: null,
      finalFilledQty: 0,
      finalEmptyQty: 1,
      finalDamagedQty: 0,
    };

    onChange([...items, added]);
    setNewProductId("");
    setShowAddRow(false);
  };

  const getFieldKeys = () => {
    if (mode === "DELIVERY_BOY") {
      return {
        filled: "filledReturnQty" as const,
        empty: "emptyReturnQty" as const,
        damaged: "damagedQty" as const,
        notes: "itemNotes" as const,
      };
    }
    if (mode === "STAFF_EDIT" && status === "CONFIRMED") {
      return {
        filled: "finalFilledQty" as const,
        empty: "finalEmptyQty" as const,
        damaged: "finalDamagedQty" as const,
        notes: "godownItemNotes" as const,
      };
    }
    return {
      filled: "verifiedFilledQty" as const,
      empty: "verifiedEmptyQty" as const,
      damaged: "verifiedDamagedQty" as const,
      notes: "godownItemNotes" as const,
    };
  };

  const keys = getFieldKeys();
  const stageForMath: CylinderClosingStatusType | string =
    mode === "DELIVERY_BOY"
      ? "SUBMITTED_TO_GODOWN"
      : mode === "STAFF_EDIT" && status === "CONFIRMED"
      ? "CONFIRMED"
      : mode === "GODOWN_VERIFY" || mode === "STAFF_EDIT"
      ? "VERIFIED_BY_GODOWN"
      : status;

  const verifiedCount = items.filter((it) => it.isVerifiedByGodown).length;
  const unaddedProducts = products.filter(
    (p) => !items.some((it) => it.productId === p.id)
  );

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {mode === "GODOWN_VERIFY" && items.length > 0 && (
            <button
              type="button"
              onClick={markAllVerified}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer ${
                verifiedCount === items.length
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                  : "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-900/50"
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              {verifiedCount === items.length
                ? `All ${items.length} Products Verified`
                : `Mark All Products Verified (${verifiedCount}/${items.length})`}
            </button>
          )}
        </div>

        {isEditable && products.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAddRow((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Other / Swapped Cylinder
          </button>
        )}
      </div>

      {/* Add Extra Product Row Bar */}
      {showAddRow && isEditable && (
        <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg flex flex-wrap items-center gap-2">
          <select
            value={newProductId}
            onChange={(e) => setNewProductId(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-blue-200 dark:border-blue-800 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="">Select cylinder / product returned...</option>
            {(unaddedProducts.length > 0 ? unaddedProducts : products).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddOtherProduct}
            disabled={!newProductId}
            className="px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            Add Row
          </button>
          <button
            type="button"
            onClick={() => setShowAddRow(false)}
            className="px-3 py-1.5 rounded-md text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Mobile Cards (< 768px) */}
      <div className="block md:hidden space-y-3">
        {items.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0F172A]">
            No vehicle loads or delivery records found for this date.
          </div>
        ) : (
          items.map((item, idx) => {
            const v = computeItemVariances(item, stageForMath);
            const flowMeta = getCylinderFlowMeta(item.flowType);
            return (
              <div
                key={`mob-cc-${item.productId}-${idx}`}
                className={`p-3.5 rounded-lg border text-xs space-y-2.5 ${
                  item.isVerifiedByGodown
                    ? "border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/20 dark:bg-emerald-950/20"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{item.productName}</p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                      Loaded: <b>{item.loadedQty}</b> · Delivered: <b className="text-blue-600 dark:text-blue-400">{item.deliveredQty}</b> · Pending:{" "}
                      <b className="text-amber-600 dark:text-amber-400">{item.pendingQty}</b>
                    </p>
                  </div>
                  {mode === "GODOWN_VERIFY" ? (
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 font-semibold text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.isVerifiedByGodown}
                        onChange={(e) => updateItem(idx, { isVerifiedByGodown: e.target.checked })}
                        className="rounded text-purple-600"
                      />
                      Verify
                    </label>
                  ) : item.isVerifiedByGodown ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                      <CheckCircle2 className="w-3 h-3" /> Verified
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">Filled Ret</label>
                    {isEditable ? (
                      <input
                        type="number"
                        min="0"
                        value={item[keys.filled]}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateItem(idx, { [keys.filled]: val });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums font-bold text-center focus:outline-none focus:border-blue-600"
                      />
                    ) : (
                      <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{v.filled}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">Empty Ret</label>
                    {isEditable ? (
                      <input
                        type="number"
                        min="0"
                        value={item[keys.empty]}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateItem(idx, { [keys.empty]: val });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums font-bold text-center focus:outline-none focus:border-blue-600"
                      />
                    ) : (
                      <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{v.empty}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">Damaged</label>
                    {isEditable ? (
                      <input
                        type="number"
                        min="0"
                        value={item[keys.damaged]}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateItem(idx, { [keys.damaged]: val });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums font-bold text-center focus:outline-none focus:border-blue-600"
                      />
                    ) : (
                      <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{v.damaged}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                  {isEditable ? (
                    <select
                      value={item.flowType}
                      onChange={(e) =>
                        updateItem(idx, { flowType: e.target.value as CylinderFlowTypeValue })
                      }
                      className="flex-1 px-2 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                    >
                      {CYLINDER_FLOW_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${flowMeta.badgeClass}`}>
                      {flowMeta.shortLabel}
                    </span>
                  )}

                  <span
                    className={`text-[10px] font-mono tabular-nums font-semibold px-2 py-0.5 rounded ${
                      v.filledVariance === 0
                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                        : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    Filled Var: {v.filledVariance > 0 ? `+${v.filledVariance}` : v.filledVariance}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (>= 768px) */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              <th className="px-3.5 py-2.5">Cylinder / Product</th>
              <th className="px-2.5 py-2.5 text-center">Loaded</th>
              <th className="px-2.5 py-2.5 text-center">Delivered</th>
              <th className="px-2.5 py-2.5 text-center">Pending</th>
              <th className="px-2.5 py-2.5 text-center">Filled Ret</th>
              <th className="px-2.5 py-2.5 text-center">Empty Ret</th>
              <th className="px-2.5 py-2.5 text-center">Damaged</th>
              <th className="px-3 py-2.5">Flow / Reason</th>
              <th className="px-2.5 py-2.5 text-center">Variance</th>
              <th className="px-3 py-2.5 text-center">Verified</th>
              {isEditable && <th className="px-2 py-2.5 text-center w-10" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={isEditable ? 11 : 10} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  No vehicle loads or delivery records found for this date.
                </td>
              </tr>
            ) : (
              items.map((item, idx) => {
                const v = computeItemVariances(item, stageForMath);
                const flowMeta = getCylinderFlowMeta(item.flowType);
                const showBoyComparison =
                  (mode === "GODOWN_VERIFY" || mode === "STAFF_EDIT") &&
                  (item.filledReturnQty !== item[keys.filled] ||
                    item.emptyReturnQty !== item[keys.empty]);

                return (
                  <tr
                    key={`${item.productId}-${idx}`}
                    className={
                      item.isVerifiedByGodown
                        ? "bg-emerald-50/20 dark:bg-emerald-950/15 hover:bg-emerald-50/35 dark:hover:bg-emerald-950/25"
                        : "hover:bg-slate-50 dark:hover:bg-slate-900/50"
                    }
                  >
                    <td className="px-3.5 py-2.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{item.productName}</p>
                      {isEditable ? (
                        <input
                          type="text"
                          value={(item[keys.notes] as string) || ""}
                          onChange={(e) => updateItem(idx, { [keys.notes]: e.target.value })}
                          placeholder="Row remarks (optional)..."
                          className="mt-1 w-full px-2 py-1 text-[10px] border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                        />
                      ) : (item.godownItemNotes || item.itemNotes) ? (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.godownItemNotes || item.itemNotes}
                        </p>
                      ) : null}
                      {showBoyComparison && (
                        <p className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400 font-medium mt-0.5">
                          Driver declared: Filled {item.filledReturnQty}, Empty {item.emptyReturnQty}
                        </p>
                      )}
                    </td>

                    <td className="px-2.5 py-2.5 text-center font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {item.loadedQty}
                    </td>

                    <td className="px-2.5 py-2.5 text-center font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                      {item.deliveredQty}
                    </td>

                    <td className="px-2.5 py-2.5 text-center font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                      {item.pendingQty}
                    </td>

                    {/* Filled Return */}
                    <td className="px-2.5 py-2.5 text-center">
                      {isEditable ? (
                        <input
                          type="number"
                          min="0"
                          value={item[keys.filled]}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            updateItem(idx, { [keys.filled]: val });
                          }}
                          className="w-16 text-center px-1.5 py-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                        />
                      ) : (
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{v.filled}</span>
                      )}
                      {item.loadedQty > 0 && (
                        <span className="block text-[9px] font-mono tabular-nums text-slate-400 mt-0.5">
                          Exp: {Math.max(0, item.loadedQty - item.deliveredQty)}
                        </span>
                      )}
                    </td>

                    {/* Empty Return */}
                    <td className="px-2.5 py-2.5 text-center">
                      {isEditable ? (
                        <input
                          type="number"
                          min="0"
                          value={item[keys.empty]}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            updateItem(idx, { [keys.empty]: val });
                          }}
                          className="w-16 text-center px-1.5 py-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                        />
                      ) : (
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{v.empty}</span>
                      )}
                      <span className="block text-[9px] font-mono tabular-nums text-slate-400 mt-0.5">
                        Cust: {item.expectedEmptyQty}
                      </span>
                    </td>

                    {/* Damaged / Leakage */}
                    <td className="px-2.5 py-2.5 text-center">
                      {isEditable ? (
                        <input
                          type="number"
                          min="0"
                          value={item[keys.damaged]}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            updateItem(idx, { [keys.damaged]: val });
                          }}
                          className="w-14 text-center px-1.5 py-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className={v.damaged > 0 ? "font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400" : "font-mono text-slate-400"}>
                          {v.damaged}
                        </span>
                      )}
                    </td>

                    {/* Flow Type */}
                    <td className="px-3 py-2.5">
                      {isEditable ? (
                        <select
                          value={item.flowType}
                          onChange={(e) =>
                            updateItem(idx, { flowType: e.target.value as CylinderFlowTypeValue })
                          }
                          className="w-40 px-2 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                        >
                          {CYLINDER_FLOW_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${flowMeta.badgeClass}`}
                        >
                          {flowMeta.shortLabel}
                        </span>
                      )}
                    </td>

                    {/* Variances */}
                    <td className="px-2.5 py-2.5 text-center">
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span
                          className={`px-2 py-0.5 rounded font-mono tabular-nums text-[10px] font-semibold whitespace-nowrap ${
                            v.filledVariance === 0
                              ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                              : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300"
                          }`}
                          title="Filled balance = (Delivered + Filled Return + Damaged) - Loaded"
                        >
                          F: {v.filledVariance > 0 ? `+${v.filledVariance}` : v.filledVariance}
                        </span>
                        {v.emptyVariance !== 0 && (
                          <span
                            className={`px-2 py-0.5 rounded font-mono tabular-nums text-[10px] font-semibold whitespace-nowrap ${
                              v.emptyVariance > 0
                                ? "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300"
                                : "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300"
                            }`}
                            title="Empty delta vs customer deliveries"
                          >
                            E: {v.emptyVariance > 0 ? `+${v.emptyVariance}` : v.emptyVariance}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Godown Product Verification Checkbox */}
                    <td className="px-3 py-2.5 text-center">
                      {mode === "GODOWN_VERIFY" || mode === "STAFF_EDIT" ? (
                        <label className="inline-flex items-center justify-center gap-1 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={item.isVerifiedByGodown}
                            onChange={(e) =>
                              updateItem(idx, { isVerifiedByGodown: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-purple-600 focus:ring-purple-500 cursor-pointer"
                          />
                          <span
                            className={`text-[10px] font-semibold ${
                              item.isVerifiedByGodown ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
                            }`}
                          >
                            {item.isVerifiedByGodown ? "OK" : "Mark"}
                          </span>
                        </label>
                      ) : item.isVerifiedByGodown ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 className="w-3 h-3" /> Yes
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Pending</span>
                      )}
                    </td>

                    {isEditable && (
                      <td className="px-2 py-2.5 text-center">
                        {item.loadedQty === 0 && item.deliveredQty === 0 && (
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            title="Remove extra row"
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

