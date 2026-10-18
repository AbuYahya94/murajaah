"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** True after hydration; false during server render. No effect + setState round trip. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

function subscribeOnline(fn: () => void) {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}
