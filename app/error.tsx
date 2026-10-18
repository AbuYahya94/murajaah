"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { useOnline } from "@/components/hooks";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const online = useOnline();
  const router = useRouter();
  const retry = () =>
    startTransition(() => {
      router.refresh(); // re-run the server render
      reset(); // and clear this error boundary
    });
  return (
    <div className="wrap wrap-read">
      <div className="empty" role="alert">
        <h1 style={{ fontSize: "1.5rem" }}>{online ? "The Quran API did not answer" : "You are offline"}</h1>
        <p className="muted">
          {online ? "Nothing you saved is lost. Please try again in a moment." : "This page needs a connection. Your review list is saved on this device."}
        </p>
        <button className="btn btn-primary" type="button" onClick={retry}>
          Try again
        </button>
      </div>
    </div>
  );
}
