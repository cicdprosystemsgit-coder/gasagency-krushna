"use client";

import { buildPdfReport, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { formatDate } from "@/lib/utils";
import {
  computeItemVariances,
  getCylinderFlowMeta,
  type CylinderClosingDTO,
} from "@/lib/cylinder-closing-helpers";

export async function exportSingleCylinderClosingPDF(
  closing: CylinderClosingDTO
): Promise<void> {
  const agency = await getClientAgencyHeader();
  const dateLabel = formatDate(closing.date);

  const bodyRows = closing.items.map((it) => {
    const v = computeItemVariances(it, closing.status);
    return [
      it.productName,
      pdfInt(it.loadedQty),
      pdfInt(it.deliveredQty),
      pdfInt(it.pendingQty),
      pdfInt(v.filled),
      pdfInt(v.empty),
      pdfInt(v.damaged),
      getCylinderFlowMeta(it.flowType).shortLabel,
      it.isVerifiedByGodown ? "Verified" : "Pending",
    ];
  });

  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Delivery Boy Cylinder Closing Report",
    subtitle: `Date: ${dateLabel} | Delivery Boy: ${closing.deliveryBoy.name} | Status: ${closing.status}`,
    filename: `Cylinder_Closing_${closing.deliveryBoy.name.replace(/\s+/g, "_")}_${closing.dateKey}.pdf`,
    orientation: "landscape",
    kpis: [
      { label: "Total Loaded", value: pdfInt(closing.totalLoaded), tone: "info" },
      { label: "Delivered", value: pdfInt(closing.totalDelivered), tone: "positive" },
      { label: "Pending", value: pdfInt(closing.totalPending), tone: "warning" },
      { label: "Filled Return", value: pdfInt(closing.totalFilledReturned), tone: "neutral" },
      { label: "Empty Return", value: pdfInt(closing.totalEmptyReturned), tone: "neutral" },
      {
        label: "Filled Variance",
        value: closing.filledVariance > 0 ? `+${closing.filledVariance}` : String(closing.filledVariance),
        tone: closing.filledVariance === 0 ? "positive" : "negative",
      },
    ],
    sections: [
      {
        kind: "table",
        heading: "Product-Wise Cylinder Reconciliation",
        head: [[
          "Product",
          "Loaded",
          "Delivered",
          "Pending",
          "Filled Ret",
          "Empty Ret",
          "Damaged",
          "Flow Type",
          "Godown Verify",
        ]],
        body: bodyRows,
        foot: [[
          "TOTAL",
          pdfInt(closing.totalLoaded),
          pdfInt(closing.totalDelivered),
          pdfInt(closing.totalPending),
          pdfInt(closing.totalFilledReturned),
          pdfInt(closing.totalEmptyReturned),
          pdfInt(closing.totalDamaged),
          "",
          "",
        ]],
      },
      ...(closing.deliveryBoyNotes || closing.godownNotes || closing.adminManagerNotes
        ? [
            {
              kind: "note" as const,
              text: [
                closing.deliveryBoyNotes ? `Delivery Boy: ${closing.deliveryBoyNotes}` : "",
                closing.godownNotes ? `Godown Keeper: ${closing.godownNotes}` : "",
                closing.adminManagerNotes ? `Admin/Manager: ${closing.adminManagerNotes}` : "",
              ]
                .filter(Boolean)
                .join(" | "),
              tone: "info" as const,
            },
          ]
        : []),
    ],
    signatures: ["Delivery Boy", "Godown Keeper", "Admin / Manager Confirmation"],
  });
}

export async function exportSingleCylinderClosingExcel(
  closing: CylinderClosingDTO
): Promise<void> {
  const dateLabel = formatDate(closing.date);
  await exportSheetsToExcel(
    `Cylinder_Closing_${closing.deliveryBoy.name.replace(/\s+/g, "_")}_${closing.dateKey}.xlsx`,
    [
      {
        name: "Cylinder Closing",
        title: `Cylinder Closing — ${closing.deliveryBoy.name} (${dateLabel})`,
        subtitle: `Vehicle: ${closing.vehicle ? `${closing.vehicle.vehicleNo} (${closing.vehicle.vehicleName})` : "Unassigned"} | Status: ${closing.status}`,
        orientation: "landscape",
        columns: [
          { header: "Product", key: "productName", type: "text", width: 26 },
          { header: "Loaded", key: "loadedQty", type: "int", sumTotal: true },
          { header: "Delivered", key: "deliveredQty", type: "int", sumTotal: true },
          { header: "Pending", key: "pendingQty", type: "int", sumTotal: true },
          { header: "Filled Return", key: "filledReturn", type: "int", sumTotal: true },
          { header: "Empty Return", key: "emptyReturn", type: "int", sumTotal: true },
          { header: "Damaged", key: "damaged", type: "int", sumTotal: true },
          { header: "Flow Type", key: "flowType", type: "text", width: 22 },
          { header: "Verified", key: "verified", type: "text", width: 14 },
          { header: "Remarks", key: "notes", type: "text", width: 30 },
        ],
        rows: closing.items.map((it) => {
          const v = computeItemVariances(it, closing.status);
          return {
            productName: it.productName,
            loadedQty: it.loadedQty,
            deliveredQty: it.deliveredQty,
            pendingQty: it.pendingQty,
            filledReturn: v.filled,
            emptyReturn: v.empty,
            damaged: v.damaged,
            flowType: getCylinderFlowMeta(it.flowType).label,
            verified: it.isVerifiedByGodown ? "Verified" : "Pending",
            notes: it.godownItemNotes || it.itemNotes || "",
          };
        }),
      },
    ]
  );
}

export async function exportCylinderClosingsRegisterPDF(
  closings: CylinderClosingDTO[]
): Promise<void> {
  const agency = await getClientAgencyHeader();
  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Cylinder Closings Register",
    subtitle: `${closings.length} closing record(s)`,
    filename: `Cylinder_Closings_Register_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: "landscape",
    sections: [
      {
        kind: "table",
        heading: "Delivery Boy Cylinder Closings",
        head: [[
          "Date",
          "Delivery Boy",
          "Vehicle",
          "Loaded",
          "Delivered",
          "Pending",
          "Filled Ret",
          "Empty Ret",
          "Damaged",
          "Variance",
          "Status",
        ]],
        body: closings.map((c) => [
          formatDate(c.date),
          c.deliveryBoy.name,
          c.vehicle ? c.vehicle.vehicleNo : "-",
          pdfInt(c.totalLoaded),
          pdfInt(c.totalDelivered),
          pdfInt(c.totalPending),
          pdfInt(c.totalFilledReturned),
          pdfInt(c.totalEmptyReturned),
          pdfInt(c.totalDamaged),
          `F:${c.filledVariance} / E:${c.emptyVariance}`,
          c.status,
        ]),
      },
    ],
  });
}

export async function exportCylinderClosingsRegisterExcel(
  closings: CylinderClosingDTO[]
): Promise<void> {
  await exportSheetsToExcel(
    `Cylinder_Closings_Register_${new Date().toISOString().slice(0, 10)}.xlsx`,
    [
      {
        name: "Cylinder Closings",
        title: "Cylinder Closings Register",
        orientation: "landscape",
        columns: [
          { header: "Date", key: "date", type: "text", width: 14 },
          { header: "Delivery Boy", key: "deliveryBoy", type: "text", width: 22 },
          { header: "Vehicle", key: "vehicle", type: "text", width: 18 },
          { header: "Loaded", key: "loaded", type: "int", sumTotal: true },
          { header: "Delivered", key: "delivered", type: "int", sumTotal: true },
          { header: "Pending", key: "pending", type: "int", sumTotal: true },
          { header: "Filled Ret", key: "filledReturn", type: "int", sumTotal: true },
          { header: "Empty Ret", key: "emptyReturn", type: "int", sumTotal: true },
          { header: "Damaged", key: "damaged", type: "int", sumTotal: true },
          { header: "Filled Variance", key: "filledVariance", type: "int", sumTotal: true },
          { header: "Status", key: "status", type: "text", width: 20 },
        ],
        rows: closings.map((c) => ({
          date: c.dateKey,
          deliveryBoy: c.deliveryBoy.name,
          vehicle: c.vehicle ? `${c.vehicle.vehicleNo}` : "-",
          loaded: c.totalLoaded,
          delivered: c.totalDelivered,
          pending: c.totalPending,
          filledReturn: c.totalFilledReturned,
          emptyReturn: c.totalEmptyReturned,
          damaged: c.totalDamaged,
          filledVariance: c.filledVariance,
          status: c.status,
        })),
      },
    ]
  );
}

