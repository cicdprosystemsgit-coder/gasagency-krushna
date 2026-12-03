"use client";

import { useEffect } from "react";

const ROOT_ROUTES = new Set([
  "/",
  "/login",
  "/signup",
  "/admin",
  "/manager",
  "/godown-keeper",
  "/delivery-boy",
  "/cashier",
  "/staff",
  "/super-admin",
]);

interface BackBridgeWindow extends Window {
  __gasAgencyHandleBack?: () => "handled" | "root" | "pass";
}

export function MobileAppBridge() {
  useEffect(() => {
    const win = window as BackBridgeWindow;

    win.__gasAgencyHandleBack = () => {
      // 1. Check if a modal, drawer, preview dialog, or full-screen overlay is open
      const openOverlay = document.querySelector<HTMLElement>(
        '[role="dialog"], [aria-modal="true"], [data-mobile-drawer="open"], .fixed.inset-0'
      );

      if (openOverlay) {
        // Dispatch Escape + custom back event for Modal, Sidebar, ExportPreviewProvider, etc.
        window.dispatchEvent(new CustomEvent("gasagency:back"));
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

        // Also click an explicit close control inside the overlay if still mounted
        const closeBtn = openOverlay.querySelector<HTMLElement>(
          '[aria-label*="Close" i], [data-back-close]'
        );
        if (closeBtn) {
          closeBtn.click();
        }
        return "handled";
      }

      // 2. Check if user is on a dashboard root screen (prevent backing into /login or accidental exit)
      const normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";
      if (ROOT_ROUTES.has(normalizedPath)) {
        return "root";
      }

      // 3. Inside a sub-page: let Android WebView navigate back cleanly inside the app
      return "pass";
    };

    return () => {
      delete win.__gasAgencyHandleBack;
    };
  }, []);

  return null;
}

