"use client";

import { useOnline } from "./hooks";

/** Says so when the device goes offline. Pages already loaded keep working; the review list is stored locally. */
export function OfflineNotice() {
  if (useOnline()) return null;
  return (
    <div className="offline" role="status">
      You are offline. Your review list is saved on this device; new pages need a connection.
    </div>
  );
}
