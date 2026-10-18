import { ContentAge } from "@/components/ContentAge";
import { MAX_AGE_MS, contentAcquiredAt } from "@/lib/cached";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Ayah } from "@/components/Ayah";
import { DiffSummary, Legend } from "@/components/DiffSummary";
import { Icon } from "@/components/Icon";
import { PairToggle } from "@/components/ReviewToggle";
import { TranslationToggle } from "@/components/TranslationToggle";
import { VerseCard } from "@/components/VerseCard";
import { compareExact } from "@/lib/compare/exact";
import { resolveKey } from "@/lib/data";
import { verseBundle } from "@/lib/verses";

// Rendered per request from the age-limited content cache (lib/cached.ts), so
// no stored HTML can outlive the 6-day content limit.
export const dynamic = "force-dynamic";

type Params = { a: string; b: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { a, b } = await params;
  return { title: `Compare ${decodeURIComponent(a)} and ${decodeURIComponent(b)}` };
}

export default async function ComparePage({ params }: { params: Promise<Params> }) {
  const { a: rawA, b: rawB } = await params;
  const [ka, kb] = await Promise.all([resolveKey(rawA), resolveKey(rawB)]);
  if (!ka || !kb) notFound();
  if (ka.key === kb.key) redirect(`/compare/${ka.key}`);

  const [A, B] = await Promise.all([verseBundle(ka.chapter, ka.verse), verseBundle(kb.chapter, kb.verse)]);
  if (!A || !B) notFound();
  const cmp = compareExact(A.verse, B.verse);
  const kinds = new Set<string>([...Object.values(cmp.marksA), ...Object.values(cmp.marksB), ...Object.values(cmp.detailA)]);

  return (
    <div className="wrap">
      <ContentAge acquiredAt={contentAcquiredAt()} maxAgeMs={MAX_AGE_MS} />
      <header className="page-head">
        <p className="eyebrow">Word-level comparison</p>
        <h1>
          {ka.key} <span className="muted">and</span> {kb.key}
        </h1>
      </header>

      <section aria-label="Differences">
        <DiffSummary cmp={cmp} a={A.verse} b={B.verse} />
        <div className="chips" style={{ marginTop: "1rem" }}>
          <PairToggle a={ka.key} b={kb.key} />
        </div>
      </section>

      <section className="section clauses-section" aria-labelledby="clauses-h">
        <div className="section-bar">
          <h2 id="clauses-h" className="eyebrow">
            Side by side
          </h2>
          <Legend kinds={kinds} />
        </div>
        <div className="clauses" role="table" aria-label={`${ka.key} and ${kb.key}, clause by clause`}>
          <div className="clause-head" role="row">
            <span role="columnheader">
              {ka.key} <span className="muted">{ka.chapter.name}</span>
            </span>
            <span role="columnheader">
              {kb.key} <span className="muted">{kb.chapter.name}</span>
            </span>
          </div>
          {cmp.rows.map((row, i) =>
            row.kind === "same" ? (
              <div key={i} className="clause clause-same" role="row">
                <div role="cell" className="clause-both">
                  <span className="clause-label">In both</span>
                  <Ayah verse={A.verse} positions={row.a} as="div" className="ayah clause-text" end={false} />
                </div>
              </div>
            ) : (
              <div key={i} className="clause clause-diff" role="row">
                <div role="cell">
                  <span className="clause-label">{ka.key}</span>
                  <Ayah verse={A.verse} kinds={cmp.marksA} details={cmp.detailA} positions={row.a} as="div" className="ayah clause-text" end={false} />
                </div>
                <div role="cell">
                  <span className="clause-label">{kb.key}</span>
                  <Ayah verse={B.verse} kinds={cmp.marksB} details={cmp.detailB} positions={row.b} as="div" className="ayah clause-text" end={false} />
                </div>
              </div>
            ),
          )}
        </div>
        <p className="attribution note">
          A textual comparison. Words are lined up by their letters, then compared exactly, vowels included; only pause marks and page ornaments are ignored. The āyāt are
          shown exactly as the API returns them.
        </p>
      </section>

      <section className="section" aria-labelledby="full-h">
        <div className="section-bar">
          <h2 id="full-h" className="eyebrow">
            Full āyāt
          </h2>
          <div className="chips">
            <TranslationToggle />
            <Link className="btn btn-quiet" prefetch={false} href={`/compare/${kb.key}/${ka.key}`}>
              <Icon name="compare" /> Swap sides
            </Link>
            <Link className="btn btn-quiet" prefetch={false} href={`/compare/${ka.key}`}>
              Compare {ka.key} with another
            </Link>
          </div>
        </div>
        <div className="compare-grid">
          <VerseCard verse={A.verse} chapter={ka.chapter} translation={A.translation} audio={A.audio} kinds={cmp.marksA} details={cmp.detailA} />
          <VerseCard verse={B.verse} chapter={kb.chapter} translation={B.translation} audio={B.audio} kinds={cmp.marksB} details={cmp.detailB} />
        </div>
      </section>
    </div>
  );
}
