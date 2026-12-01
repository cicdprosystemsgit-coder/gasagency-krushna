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

  return (
    <>
      {children}
      <ExportPreviewModal request={request} onClose={() => setRequest(null)} />
      <DownloadStatusOverlay />
    </>
  );
}

