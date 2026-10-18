import Link from "next/link";

/**
 * Header wordmark. A logo is coming separately: put it in the `.brand-logo`
 * slot (an <svg> or <img>, about 32 px); the slot is hidden while empty, and
 * the wordmark stays beside it.
 */
export function Brand() {
  return (
    <Link prefetch={false} href="/" className="brand" aria-label="Murāja‘ah, home">
      <span className="brand-logo" aria-hidden="true"></span>
      <span>Murāja‘ah</span>
      <span className="brand-ar" lang="ar" aria-hidden="true">
        مراجعة
      </span>
    </Link>
  );
}
