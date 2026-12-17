"use client";
import * as React from "react";

/*
 * "Install app": Chrome and Edge fire `beforeinstallprompt` when the app can
 * be installed; keeping the event lets the side bar offer the install itself.
 * Safari on iPhone and iPad fires nothing, so there the side bar shows a
 * one-line hint (Share → Add to Home Screen) instead. Neither shows once the
 * app runs installed.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// Registered when the module loads, so an event fired before React mounts is kept.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

/** Running as the installed app (home screen, dock or app window). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

/** iPhone or iPad Safari (iPadOS reports itself as a Mac with touch). Other
 *  iOS browsers (CriOS, FxiOS, EdgiOS) cannot add to the home screen the same way. */
export function isIosSafari(userAgent: string, maxTouchPoints: number): boolean {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return ios && /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
}

export type InstallOffer = { kind: "prompt"; install: () => Promise<void> } | { kind: "ios" } | null;

export function useInstallOffer(): InstallOffer {
  const [, rerender] = React.useReducer((n: number) => n + 1, 0);
  const [env, setEnv] = React.useState<{ standalone: boolean; ios: boolean } | null>(null);

  React.useEffect(() => {
    listeners.add(rerender);
    setEnv({ standalone: isStandalone(), ios: isIosSafari(navigator.userAgent, navigator.maxTouchPoints || 0) });
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  // Decided after mount only, so server and client HTML agree.
  if (!env || env.standalone) return null;
  if (deferred) {
    const event = deferred;
    return {
      kind: "prompt",
      install: async () => {
        await event.prompt();
        await event.userChoice.catch(() => undefined);
        deferred = null;
        notify();
      },
    };
  }
  return env.ios ? { kind: "ios" } : null;
}
