import Link from "next/link";
import { Wordmark } from "./Wordmark";

/** The name with U+02BF (ayn), written as an escape: the UI font has no glyph for it, so it is used only where it is not rendered. */
const NAME = "Mur\u0101ja\u02BFah";

/** Header brand: the Arabic wordmark with the Latin name beside it (UI font). Links home. */
export function Brand() {
  return (
    <Link prefetch={false} href="/" className="brand" aria-label={NAME}>
      <Wordmark className="brand-wordmark" />
      <span className="brand-latin" aria-hidden="true">
        Murāja‘ah
      </span>
    </Link>
  );
}
