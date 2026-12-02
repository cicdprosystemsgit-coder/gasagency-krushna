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
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                verifiedCount === items.length
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100"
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Other / Swapped Cylinder
          </button>
        )}
      </div>

      {/* Add Extra Product Row Bar */}
      {showAddRow && isEditable && (
        <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex flex-wrap items-center gap-2">
          <select
            value={newProductId}
            onChange={(e) => setNewProductId(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-2 text-xs bg-white border border-blue-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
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
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            Add Row
          </button>
          <button
            type="button"
            onClick={() => setShowAddRow(false)}
            className="px-3 py-2 rounded-lg text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Mobile Cards (< 768px) */}
      <div className="block md:hidden space-y-3">
        {items.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-400 border border-zinc-100 rounded-xl">
            No vehicle loads or delivery records found for this date.
          </div>
        ) : (
          items.map((item, idx) => {
            const v = computeItemVariances(item, stageForMath);
            const flowMeta = getCylinderFlowMeta(item.flowType);
            return (
              <div
                key={`mob-cc-${item.productId}-${idx}`}
                className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                  item.isVerifiedByGodown
                    ? "border-emerald-200 bg-emerald-50/20"
                    : "border-zinc-200 bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-zinc-900">{item.productName}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Loaded: <b>{item.loadedQty}</b> · Delivered: <b className="text-blue-700">{item.deliveredQty}</b> · Pending:{" "}
                      <b className="text-amber-700">{item.pendingQty}</b>
                    </p>
                  </div>
                  {mode === "GODOWN_VERIFY" ? (
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-purple-200 bg-purple-50 text-purple-800 font-bold text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.isVerifiedByGodown}
                        onChange={(e) => updateItem(idx, { isVerifiedByGodown: e.target.checked })}
                        className="rounded text-purple-600"
                      />
                      Verify
                    </label>
                  ) : item.isVerifiedByGodown ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" /> Verified
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-zinc-500 mb-0.5">Filled Ret</label>
                    {isEditable ? (
                      <input
                        type="number"
                        min="0"
                        value={item[keys.filled]}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateItem(idx, { [keys.filled]: val });
                        }}
                        className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg font-bold text-center"
                      />
                    ) : (
                      <p className="font-bold text-zinc-800">{v.filled}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-zinc-500 mb-0.5">Empty Ret</label>
                    {isEditable ? (
                      <input
                        type="number"
                        min="0"
                        value={item[keys.empty]}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateItem(idx, { [keys.empty]: val });
                        }}
                        className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg font-bold text-center"
                      />
                    ) : (
                      <p className="font-bold text-zinc-800">{v.empty}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-zinc-500 mb-0.5">Damaged</label>
                    {isEditable ? (
                      <input
                        type="number"
                        min="0"
                        value={item[keys.damaged]}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateItem(idx, { [keys.damaged]: val });
                        }}
                        className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg font-bold text-center"
                      />
                    ) : (
                      <p className="font-bold text-zinc-800">{v.damaged}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-100">
                  {isEditable ? (
                    <select
                      value={item.flowType}
                      onChange={(e) =>
                        updateItem(idx, { flowType: e.target.value as CylinderFlowTypeValue })
                      }
                      className="flex-1 px-2 py-1.5 text-[11px] border border-zinc-200 rounded-lg bg-zinc-50 font-semibold"
                    >
                      {CYLINDER_FLOW_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${flowMeta.badgeClass}`}>
                      {flowMeta.shortLabel}
                    </span>
                  )}

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      v.filledVariance === 0
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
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
      <div className="hidden md:block overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-bold uppercase text-[10px]">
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
          <tbody className="divide-y divide-zinc-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={isEditable ? 11 : 10} className="px-4 py-8 text-center text-zinc-400">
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
                        ? "bg-emerald-50/20 hover:bg-emerald-50/35"
                        : "hover:bg-zinc-50/60"
                    }
                  >
                    <td className="px-3.5 py-3">
                      <p className="font-bold text-zinc-900">{item.productName}</p>
                      {isEditable ? (
                        <input
                          type="text"
                          value={(item[keys.notes] as string) || ""}
                          onChange={(e) => updateItem(idx, { [keys.notes]: e.target.value })}
                          placeholder="Row remarks (optional)..."
                          className="mt-1 w-full px-2 py-1 text-[10px] border border-zinc-200 rounded-md bg-zinc-50/50 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      ) : (item.godownItemNotes || item.itemNotes) ? (
                        <p className="text-[10px] text-zinc-500 mt-0.5">
                          {item.godownItemNotes || item.itemNotes}
                        </p>
                      ) : null}
                      {showBoyComparison && (
                        <p className="text-[10px] text-amber-700 font-medium mt-0.5">
                          Driver declared: Filled {item.filledReturnQty}, Empty {item.emptyReturnQty}
                        </p>
                      )}
                    </td>

                    <td className="px-2.5 py-3 text-center font-bold text-zinc-800">
                      {item.loadedQty}
                    </td>

                    <td className="px-2.5 py-3 text-center font-bold text-blue-700">
                      {item.deliveredQty}
                    </td>

                    <td className="px-2.5 py-3 text-center font-bold text-amber-700">
                      {item.pendingQty}
                    </td>

                    {/* Filled Return */}
                    <td className="px-2.5 py-3 text-center">
                      {isEditable ? (
                        <input
                          type="number"
                          min="0"
                          value={item[keys.filled]}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            updateItem(idx, { [keys.filled]: val });
                          }}
                          className="w-16 text-center px-1.5 py-1 border border-zinc-200 rounded-lg font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      ) : (
                        <span className="font-bold text-zinc-900">{v.filled}</span>
                      )}
                      {item.loadedQty > 0 && (
                        <span className="block text-[9px] text-zinc-400 mt-0.5">
                          Exp: {Math.max(0, item.loadedQty - item.deliveredQty)}
                        </span>
                      )}
                    </td>

                    {/* Empty Return */}
                    <td className="px-2.5 py-3 text-center">
                      {isEditable ? (
                        <input
                          type="number"
                          min="0"
                          value={item[keys.empty]}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            updateItem(idx, { [keys.empty]: val });
                          }}
                          className="w-16 text-center px-1.5 py-1 border border-zinc-200 rounded-lg font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      ) : (
                        <span className="font-bold text-zinc-900">{v.empty}</span>
                      )}
                      <span className="block text-[9px] text-zinc-400 mt-0.5">
                        Cust: {item.expectedEmptyQty}
                      </span>
                    </td>

                    {/* Damaged / Leakage */}
                    <td className="px-2.5 py-3 text-center">
                      {isEditable ? (
                        <input
                          type="number"
                          min="0"
                          value={item[keys.damaged]}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            updateItem(idx, { [keys.damaged]: val });
                          }}
                          className="w-14 text-center px-1.5 py-1 border border-zinc-200 rounded-lg font-bold text-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-400"
                        />
                      ) : (
                        <span className={v.damaged > 0 ? "font-bold text-orange-700" : "text-zinc-400"}>
                          {v.damaged}
                        </span>
                      )}
                    </td>

                    {/* Flow Type */}
                    <td className="px-3 py-3">
                      {isEditable ? (
                        <select
                          value={item.flowType}
                          onChange={(e) =>
                            updateItem(idx, { flowType: e.target.value as CylinderFlowTypeValue })
                          }
                          className="w-40 px-2 py-1.5 text-[11px] border border-zinc-200 rounded-lg bg-white font-medium text-zinc-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {CYLINDER_FLOW_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${flowMeta.badgeClass}`}
                        >
                          {flowMeta.shortLabel}
                        </span>
                      )}
                    </td>

                    {/* Variances */}
                    <td className="px-2.5 py-3 text-center">
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                            v.filledVariance === 0
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                          title="Filled balance = (Delivered + Filled Return + Damaged) - Loaded"
                        >
                          F: {v.filledVariance > 0 ? `+${v.filledVariance}` : v.filledVariance}
                        </span>
                        {v.emptyVariance !== 0 && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                              v.emptyVariance > 0
                                ? "bg-teal-50 text-teal-700"
                                : "bg-amber-50 text-amber-800"
                            }`}
                            title="Empty delta vs customer deliveries"
                          >
                            E: {v.emptyVariance > 0 ? `+${v.emptyVariance}` : v.emptyVariance}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Godown Product Verification Checkbox */}
                    <td className="px-3 py-3 text-center">
                      {mode === "GODOWN_VERIFY" || mode === "STAFF_EDIT" ? (
                        <label className="inline-flex items-center justify-center gap-1 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={item.isVerifiedByGodown}
                            onChange={(e) =>
                              updateItem(idx, { isVerifiedByGodown: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-zinc-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                          />
                          <span
                            className={`text-[10px] font-bold ${
                              item.isVerifiedByGodown ? "text-emerald-700" : "text-zinc-400"
                            }`}
                          >
                            {item.isVerifiedByGodown ? "OK" : "Mark"}
                          </span>
                        </label>
                      ) : item.isVerifiedByGodown ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" /> Yes
                        </span>
                      ) : (
                        <span className="text-[10px] text-zinc-400 font-medium">Pending</span>
                      )}
                    </td>

                    {isEditable && (
                      <td className="px-2 py-3 text-center">
                        {item.loadedQty === 0 && item.deliveredQty === 0 && (
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            title="Remove extra row"
                            className="p-1 text-zinc-400 hover:text-rose-600 rounded transition cursor-pointer"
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

