import Link from "next/link";
import { Ayah } from "./Ayah";
import { PlayButton } from "./PlayButton";
import { ReviewToggle } from "./ReviewToggle";
import type { Kind } from "@/lib/compare/exact";
import type { Chapter, Verse } from "@/lib/types";

export const RECITER = "Mishari Rashid al-‘Afasy";

/** One āyah in a card: reference, audio, review toggle, verbatim text, translation. */
export function VerseCard({
  verse,
  chapter,
  translation,
  audio,
  kinds,
  details,
  headingLevel = 2,
}: {
  verse: Verse;
  chapter: Chapter;
  translation: string | undefined;
  audio: string | undefined;
  kinds?: Record<number, Kind>;
  details?: Record<number, "vowels" | "changed">;
  headingLevel?: 2 | 3;
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  const page = Math.floor((verse.n - 1) / 50) + 1;
  const readHref = `/surah/${chapter.id}${page > 1 ? `/${page}` : ""}#v${verse.n}`;
  return (
    <article className="compare-card" aria-labelledby={`h-${verse.key}`}>
      <div className="verse-bar">
        <H id={`h-${verse.key}`} style={{ fontSize: "1rem" }}>
          <Link className="verse-key" prefetch={false} href={readHref}>
            {verse.key}
          </Link>{" "}
          <span className="muted" style={{ fontWeight: 400 }}>
            {chapter.name}
          </span>
        </H>
        <span className="spacer" />
        <PlayButton verseKey={verse.key} src={audio} reciter={RECITER} />
        <ReviewToggle verseKey={verse.key} />
      </div>
      <Ayah verse={verse} kinds={kinds} details={details} as="div" />
      {translation ? (
        <div className="translation-block">
          <p className="translation" lang="en" translate="no">
            {translation}
          </p>
        </div>
      ) : null}
    </article>
  );
}
