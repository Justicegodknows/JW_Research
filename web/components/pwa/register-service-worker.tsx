"use client";

// Registers the offline worker (public/sw.js) once the page has loaded, so it
// never competes with the first screen. After vlincta-AI's component.
import { useEffect } from "react";

import { serviceWorkerUrl } from "@/lib/pwa/app";

export function RegisterServiceWorker({ build }: { build: string }) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register(serviceWorkerUrl(build), { scope: "/" }).catch(() => {
        // A browser that refuses a worker (private mode, a policy) still has
        // the app online; nothing to tell.
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, [build]);
  return null;
}
