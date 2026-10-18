"use client";

import { useState } from "react";
import { useHydrated } from "./hooks";

const KEYS = ["murajaah:review:v1", "murajaah:prefs:v1"];

/** "Delete my data": removes everything this app stored in this browser. */
export function DeleteMyData() {
  const hydrated = useHydrated();
  const [state, setState] = useState<"idle" | "confirm" | "done" | "failed">("idle");
  if (!hydrated) return null;
  const run = () => {
    try {
      for (const k of KEYS) window.localStorage.removeItem(k);
      setState("done");
      window.dispatchEvent(new StorageEvent("storage", { key: KEYS[0] }));
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="delete-data" id="delete-my-data">
      {state === "idle" && (
        <button type="button" className="btn" onClick={() => setState("confirm")}>
          Delete my data
        </button>
      )}
      {state === "confirm" && (
        <div className="chips" role="group" aria-label="Confirm deletion">
          <span>Delete your review list and preferences from this browser?</span>
          <button type="button" className="btn btn-primary" onClick={run}>
            Yes, delete
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setState("idle")}>
            Cancel
          </button>
        </div>
      )}
      {state === "done" && <p role="status">Deleted. This browser now holds nothing from Murāja‘ah.</p>}
      {state === "failed" && <p role="alert">This browser blocked access to its storage. Clear this site&apos;s data in your browser settings instead.</p>}
    </div>
  );
}
