"use client";

import { useEffect } from "react";
import { registerServiceWorker, webPushSupported } from "@/lib/push/browser-push";

/** Registers public/sw.js on every page, so the installed app receives pushes; renders nothing. */
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    // A browser without Web Push gains nothing from the worker; a failed registration only means no notifications.
    if (webPushSupported()) registerServiceWorker().catch(() => {});
  }, []);
  return null;
}
