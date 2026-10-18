import type { Metadata } from "next";
import { ReviewList } from "@/components/ReviewList";

export const metadata: Metadata = { title: "Review again" };

export default function ReviewPage() {
  return (
    <div className="wrap wrap-read">
      <header style={{ margin: "2rem 0 1rem", display: "grid", gap: "0.5rem" }}>
        <p className="eyebrow">Review again</p>
        <h1 style={{ fontSize: "1.6rem" }}>Your review list</h1>
        <p className="muted">Āyāt you saved, newest first; ones you have revised move down. The list is stored only in this browser.</p>
      </header>
      <ReviewList />
    </div>
  );
}
