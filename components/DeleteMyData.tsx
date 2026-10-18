"use client";

import { useState } from "react";
import { clearAll } from "@/lib/review/store";
import { useHydrated } from "./hooks";

/** "Delete my data": removes everything this app stored, persistent and in-session, and says exactly what happened. */
export function DeleteMyData() {
  const hydrated = useHydrated();
  const [state, setState] = useState<"idle" | "confirm" | "done" | "partial">("idle");
  if (!hydrated) return null;
  const run = () => setState(clearAll().persistent ? "done" : "partial");
  return (
    <div className="delete-data" id="delete-my-data">
      {state === "idle" && (
        <button type="button" className="btn" onClick={() => setState("confirm")}>
          Delete my data
        </button>
      )}
      {state === "confirm" && (
        <div className="chips" role="group" aria-label="Confirm deletion">
          <span>Delete your review list, notes and preferences from this browser?</span>
          <button type="button" className="btn btn-primary" onClick={run}>
            Yes, delete
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setState("idle")}>
            Cancel
          </button>
        </div>
      )}
      {state === "done" && <p role="status">Deleted. This browser now holds nothing from Murāja‘ah.</p>}
      {state === "partial" && (
        <p role="alert">
          Cleared from this session, but this browser blocked access to its storage, so a saved copy may remain. Clear this site&apos;s data in your browser settings
          to finish.
        </p>
      )}
    </div>
  );
}
