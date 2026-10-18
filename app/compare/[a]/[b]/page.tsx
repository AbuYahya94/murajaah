import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { TranslationToggle } from "@/components/TranslationToggle";
import { VerseCard } from "@/components/VerseCard";
import { compareVerses } from "@/lib/compare/compare";
import { resolveKey } from "@/lib/data";
import { verseBundle } from "@/lib/verses";
import type { Verse } from "@/lib/types";

export const revalidate = 86400;

type Params = { a: string; b: string };

export async function generateStaticParams(): Promise<Params[]> {
  return []; // rendered on first request, then cached (ISR)
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { a, b } = await params;
  return { title: `Compare ${decodeURIComponent(a)} and ${decodeURIComponent(b)}` };
}

function words(n: number) {
  return `${n} ${n === 1 ? "word" : "words"}`;
}

function Groups({ verse, groups }: { verse: Verse; groups: number[][] }) {
  if (groups.length === 0) return <span className="muted">None</span>;
  const byPos = new Map(verse.words.map((w) => [w.p, w.t]));
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.25rem 1.25rem", justifyContent: "flex-end" }}>
      {groups.map((g) => (
        <span key={g[0]} lang="ar" dir="rtl" translate="no">
          {g.map((p) => byPos.get(p)).join(" ")}
        </span>
      ))}
    </div>
  );
}

export default async function ComparePage({ params }: { params: Promise<Params> }) {
  const { a: rawA, b: rawB } = await params;
  const [ka, kb] = await Promise.all([resolveKey(rawA), resolveKey(rawB)]);
  if (!ka || !kb) notFound();
  if (ka.key === kb.key) redirect(`/compare/${ka.key}`);

  const [A, B] = await Promise.all([verseBundle(ka.chapter, ka.verse), verseBundle(kb.chapter, kb.verse)]);
  if (!A || !B) notFound();
  const cmp = compareVerses(A.verse, B.verse);
  const identical = cmp.onlyA.length === 0 && cmp.onlyB.length === 0;

  return (
    <div className="wrap">
      <header style={{ margin: "2rem 0 0.5rem", display: "grid", gap: "0.5rem" }}>
        <p className="eyebrow">Word-level comparison</p>
        <h1 style={{ fontSize: "1.6rem" }}>
          {ka.key} and {kb.key}
        </h1>
      </header>

      <section className="summary" aria-label="Summary">
        <p>
          {identical ? (
            <>These two āyāt have identical wording.</>
          ) : (
            <>
              {words(cmp.shared)} appear in both, in the same order. {words(cmp.onlyA.length)} appear only in {ka.key}; {words(cmp.onlyB.length)} only in {kb.key}.
            </>
          )}
        </p>
        <div className="chips" style={{ alignItems: "center" }}>
          {!identical && (
            <span className="legend">
              <span className="swatch" aria-hidden="true" /> Marked words differ from the other āyah
            </span>
          )}
          <span className="spacer" style={{ flex: 1 }} />
          <TranslationToggle />
          <Link className="btn" prefetch={false} href={`/compare/${kb.key}/${ka.key}`}>
            <Icon name="compare" /> Swap
          </Link>
          <Link className="btn" prefetch={false} href={`/compare/${ka.key}`}>
            Compare {ka.key} with another
          </Link>
        </div>
      </section>

      <div className="compare-grid">
        <VerseCard verse={A.verse} chapter={ka.chapter} translation={A.translation} audio={A.audio} marked={new Set(cmp.onlyA)} partner={kb.key} />
        <VerseCard verse={B.verse} chapter={kb.chapter} translation={B.translation} audio={B.audio} marked={new Set(cmp.onlyB)} partner={ka.key} />
      </div>

      {!identical && (
        <section className="section" aria-labelledby="diff-h">
          <h2 id="diff-h" className="eyebrow">
            The differing words
          </h2>
          <table className="diff-table">
            <thead>
              <tr>
                <th scope="col">Āyah</th>
                <th scope="col" style={{ textAlign: "right" }}>
                  Words not in the other āyah
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{ka.key}</th>
                <td className="ar-cell">
                  <Groups verse={A.verse} groups={cmp.groupsA} />
                </td>
              </tr>
              <tr>
                <th scope="row">{kb.key}</th>
                <td className="ar-cell">
                  <Groups verse={B.verse} groups={cmp.groupsB} />
                </td>
              </tr>
            </tbody>
          </table>
          <p className="attribution" style={{ marginTop: "0.75rem" }}>
            Words are matched after removing vowel marks and Qur&apos;anic annotation signs, then aligned in order. This is a textual comparison only; the āyāt above are shown
            exactly as the API returns them.
          </p>
        </section>
      )}
    </div>
  );
}
