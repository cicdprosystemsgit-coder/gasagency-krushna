"use client";

import React, { useEffect, useState } from "react";
import { registerExportPreviewListener, type ExportPreviewRequest } from "@/lib/export-preview-bridge";
import { ExportPreviewModal } from "@/components/ui/ExportPreviewModal";
import { DownloadStatusOverlay } from "@/components/ui/DownloadStatusOverlay";

export function ExportPreviewProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<ExportPreviewRequest | null>(null);

  useEffect(() => {
    registerExportPreviewListener((req) => {
      setRequest(req);
    });
    return () => registerExportPreviewListener(null);
  }, []);

  useEffect(() => {
    if (!request) return;
    const closePreview = () => setRequest(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePreview();
    };
    window.addEventListener("gasagency:back", closePreview);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("gasagency:back", closePreview);
      window.removeEventListener("keydown", onKey);
    };
  }, [request]);

  return (
    <>
      {children}
      <ExportPreviewModal request={request} onClose={() => setRequest(null)} />
      <DownloadStatusOverlay />
    </>
  );
}

