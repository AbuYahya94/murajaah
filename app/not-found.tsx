import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap wrap-read">
      <div className="empty">
        <h1 style={{ fontSize: "1.5rem" }}>Not found</h1>
        <p className="muted">That page or āyah is not available here. This demo serves Al-Fatihah and Al-Baqarah.</p>
        <Link prefetch={false} className="btn btn-primary" href="/">
          Go home
        </Link>
      </div>
    </div>
  );
}
