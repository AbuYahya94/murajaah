"use client";

import { useOnline } from "@/components/hooks";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const online = useOnline();
  return (
    <div className="wrap wrap-read">
      <div className="empty" role="alert">
        <h1 style={{ fontSize: "1.5rem" }}>{online ? "Something went wrong" : "You are offline"}</h1>
        <p className="muted">
          {online
            ? "The Quran API did not answer in time. Nothing you saved is lost; please try again."
            : "This page needs a connection. Your review list is saved on this device."}
        </p>
        <button className="btn btn-primary" type="button" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
