export default function Loading() {
  return (
    <div className="wrap" aria-busy="true" aria-live="polite">
      <p className="sr-only">Loading comparison</p>
      <div className="skeleton" style={{ margin: "2rem 0 1rem", minHeight: "4rem" }} />
      <div className="compare-grid">
        <div className="skeleton" style={{ minHeight: "14rem" }} />
        <div className="skeleton" style={{ minHeight: "14rem" }} />
      </div>
    </div>
  );
}
