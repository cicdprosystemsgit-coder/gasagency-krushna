"use client";

import { buildPdfReport, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { formatDate } from "@/lib/utils";
import {
  computeProductVariances,
  type GodownDayEndReportDTO,
} from "@/lib/godown-day-end-types";

export async function exportGodownDayEndPDF(report: GodownDayEndReportDTO): Promise<void> {
  const agency = await getClientAgencyHeader();
  const dateLabel = formatDate(report.dateKey);
  const variances = computeProductVariances(report.entries, report.systemSnapshot);

  const locationRows = report.entries.map((e) => [
    e.locationType === "GODOWN"
      ? "Main Godown"
      : e.locationType === "VEHICLE"
      ? `Vehicle: ${e.locationLabel}`
      : `Other: ${e.locationLabel}`,
    e.productName,
    pdfInt(e.filledQty),
    pdfInt(e.emptyQty),
    pdfInt(e.damagedQty),
    e.notes || "-",
  ]);

  const varianceRows = variances.map((v) => [
    v.productName,
    `${pdfInt(v.declaredFilled)} / ${pdfInt(v.systemAvailableFilled)}`,
    v.filledVariance === 0
      ? "Matched"
      : v.filledVariance > 0
      ? `+${pdfInt(v.filledVariance)}`
      : pdfInt(v.filledVariance),
    `${pdfInt(v.declaredEmpty)} / ${pdfInt(v.systemAvailableEmpty)}`,
    v.emptyVariance === 0
      ? "Matched"
      : v.emptyVariance > 0
      ? `+${pdfInt(v.emptyVariance)}`
      : pdfInt(v.emptyVariance),
    pdfInt(v.declaredDamaged),
  ]);

  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Godown Day-End Physical Stock Report",
    subtitle: `Closing Date: ${dateLabel} | Submitted By: ${report.submittedBy.name} | Status: ${report.status}`,
    filename: `Godown_Day_End_${report.dateKey}.pdf`,
    orientation: "landscape",
    kpis: [
      {
        label: "Godown Physical (Full / Empty)",
        value: `${pdfInt(report.godownFilledTotal)} / ${pdfInt(report.godownEmptyTotal)}`,
        tone: "info",
      },
      {
        label: "In Vehicles (Full / Empty)",
        value: `${pdfInt(report.vehicleFilledTotal)} / ${pdfInt(report.vehicleEmptyTotal)}`,
        tone: "neutral",
      },
      {
        label: "Other Locations (Full / Empty)",
        value: `${pdfInt(report.otherFilledTotal)} / ${pdfInt(report.otherEmptyTotal)}`,
        tone: "neutral",
      },
      {
        label: "Declared Total (Full / Empty)",
        value: `${pdfInt(report.totalDeclaredFilled)} / ${pdfInt(report.totalDeclaredEmpty)}`,
        tone: "positive",
      },
      {
        label: "System Variance (Full / Empty)",
        value: `${report.filledVariance >= 0 ? `+${report.filledVariance}` : report.filledVariance} / ${report.emptyVariance >= 0 ? `+${report.emptyVariance}` : report.emptyVariance}`,
        tone: report.filledVariance === 0 && report.emptyVariance === 0 ? "positive" : "warning",
      },
    ],
    sections: [
      {
        kind: "table",
        heading: "Location-wise Physical Cylinder Stock Declaration",
        head: [["Location", "Cylinder Type", "Full (Filled)", "Empty", "Damaged", "Remarks"]],
        body: locationRows,
        foot: [[
          "TOTAL DECLARED",
          "",
          pdfInt(report.totalDeclaredFilled),
          pdfInt(report.totalDeclaredEmpty),
          pdfInt(report.totalDeclaredDamaged),
          "",
        ]],
        columnStyles: {
          2: { halign: "right", fontStyle: "bold" },
          3: { halign: "right", fontStyle: "bold" },
          4: { halign: "right" },
        },
      },
      {
        kind: "table",
        heading: "Product-wise Physical vs System Available Comparison (Informational)",
        head: [[
          "Cylinder Type",
          "Full (Decl. / Sys.)",
          "Full Var.",
          "Empty (Decl. / Sys.)",
          "Empty Var.",
          "Damaged",
        ]],
        body: varianceRows,
        columnStyles: {
          1: { halign: "right" },
          2: { halign: "right", fontStyle: "bold" },
          3: { halign: "right" },
          4: { halign: "right", fontStyle: "bold" },
          5: { halign: "right" },
        },
      },
      ...(report.keeperNotes
        ? [{ kind: "note" as const, text: `Godown Keeper Notes: ${report.keeperNotes}`, tone: "info" as const }]
        : []),
    ],
    signatures: ["Godown Keeper", "Manager Verification", "Admin Approval"],
  });
}

export async function exportGodownDayEndExcel(report: GodownDayEndReportDTO): Promise<void> {
  const dateLabel = formatDate(report.dateKey);
  const variances = computeProductVariances(report.entries, report.systemSnapshot);

  await exportSheetsToExcel(`Godown_Day_End_${report.dateKey}.xlsx`, [
    {
      name: "Location Stock",
      title: `Godown Day-End Physical Stock (${dateLabel})`,
      subtitle: `Submitted By: ${report.submittedBy.name} | Status: ${report.status}`,
      orientation: "landscape",
      kpis: [
        { label: "Total Full Declared", value: report.totalDeclaredFilled, type: "int" },
        { label: "Total Empty Declared", value: report.totalDeclaredEmpty, type: "int" },
        { label: "Godown Full", value: report.godownFilledTotal, type: "int" },
        { label: "In Vehicles Full", value: report.vehicleFilledTotal, type: "int" },
        { label: "Damaged", value: report.totalDeclaredDamaged, type: "int" },
      ],
      columns: [
        { header: "Location Type", key: "locationType", type: "text", width: 16 },
        { header: "Location / Vehicle", key: "locationLabel", type: "text", width: 28 },
        { header: "Cylinder Type", key: "productName", type: "text", width: 20 },
        { header: "Full (Filled)", key: "filledQty", type: "int", sumTotal: true },
        { header: "Empty", key: "emptyQty", type: "int", sumTotal: true },
        { header: "Damaged", key: "damagedQty", type: "int", sumTotal: true },
        { header: "Notes", key: "notes", type: "text", wrap: true, width: 28 },
      ],
      rows: report.entries.map((e) => ({
        locationType: e.locationType,
        locationLabel: e.locationLabel,
        productName: e.productName,
        filledQty: e.filledQty,
        emptyQty: e.emptyQty,
        damagedQty: e.damagedQty,
        notes: e.notes || "",
      })),
    },
    {
      name: "System Comparison",
      title: `Physical vs System Available Comparison (${dateLabel})`,
      columns: [
        { header: "Cylinder Type", key: "productName", type: "text", width: 22 },
        { header: "Declared Full", key: "declaredFilled", type: "int", sumTotal: true },
        { header: "System Available Full", key: "systemAvailableFilled", type: "int", sumTotal: true },
        { header: "Full Variance", key: "filledVariance", type: "int", sumTotal: true },
        { header: "Declared Empty", key: "declaredEmpty", type: "int", sumTotal: true },
        { header: "System Available Empty", key: "systemAvailableEmpty", type: "int", sumTotal: true },
        { header: "Empty Variance", key: "emptyVariance", type: "int", sumTotal: true },
        { header: "Damaged", key: "declaredDamaged", type: "int", sumTotal: true },
      ],
      rows: variances.map((v) => ({
        productName: v.productName,
        declaredFilled: v.declaredFilled,
        systemAvailableFilled: v.systemAvailableFilled,
        filledVariance: v.filledVariance,
        declaredEmpty: v.declaredEmpty,
        systemAvailableEmpty: v.systemAvailableEmpty,
        emptyVariance: v.emptyVariance,
        declaredDamaged: v.declaredDamaged,
      })),
    },
  ]);
}

