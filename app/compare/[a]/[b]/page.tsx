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
import { PairNote } from "@/components/PairNote";
import { TafsirColumn } from "@/components/TafsirColumn";
import { TafsirPicker } from "@/components/TafsirPicker";
import { getTafsir, getTafsirResources } from "@/lib/cached";
import { DEFAULT_TAFSIR, TAFSIR_CHOICES } from "@/lib/qf/content";
import { normalizeWord } from "@/lib/quran/normalize";
import type { TafsirResource } from "@/lib/types";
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

export default async function ComparePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ tafsir?: string }> }) {
  const { a: rawA, b: rawB } = await params;
  const [ka, kb] = await Promise.all([resolveKey(rawA), resolveKey(rawB)]);
  if (!ka || !kb) notFound();
  if (ka.key === kb.key) redirect(`/compare/${ka.key}`);

  const [A, B] = await Promise.all([verseBundle(ka.chapter, ka.verse), verseBundle(kb.chapter, kb.verse)]);
  if (!A || !B) notFound();
  const cmp = compareExact(A.verse, B.verse);

  // Understand: tafsir for both āyāt, verbatim. Missing tafsir never breaks the page.
  const resources = await getTafsirResources().catch(() => [] as TafsirResource[]);
  const choices = TAFSIR_CHOICES.map((id) => resources.find((r) => r.id === id)).filter((r): r is TafsirResource => !!r);
  const wanted = Number((await searchParams).tafsir);
  const tafsirId = choices.some((c) => c.id === wanted) ? wanted : DEFAULT_TAFSIR;
  const [tafA, tafB] = await Promise.all([getTafsir(tafsirId, ka.key).catch(() => null), getTafsir(tafsirId, kb.key).catch(() => null)]);
  const resource = choices.find((c) => c.id === tafsirId);
  // The differing words, verbatim from the API, de-duplicated by comparison key.
  const terms: string[] = [];
  const seen = new Set<string>();
  for (const [verse, marks] of [
    [A.verse, cmp.marksA],
    [B.verse, cmp.marksB],
  ] as const) {
    for (const w of verse.words) {
      if (marks[w.p] === "same") continue;
      const k = normalizeWord(w.t);
      if (k && !seen.has(k)) {
        seen.add(k);
        terms.push(w.t);
      }
    }
  }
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
      <section className="section understand" id="understand" aria-labelledby="understand-h">
        <div className="section-bar">
          <h2 id="understand-h" className="section-title">
            Why might they differ?
          </h2>
          {choices.length > 1 && <TafsirPicker options={choices} current={tafsirId} />}
        </div>
        <p className="section-lede">
          The tafsir of each āyah, as published. Marked words show where it mentions the words that differ; that is a search, not an explanation.
        </p>
        {tafA && tafB ? (
          <div className="tafsir-grid">
            <TafsirColumn verse={A.verse} tafsir={tafA} resource={resource} terms={terms} idPrefix="ta" />
            <TafsirColumn verse={B.verse} tafsir={tafB} resource={resource} terms={terms} idPrefix="tb" />
          </div>
        ) : (
          <p className="notice">Tafsir could not be loaded right now. The comparison above is unaffected.</p>
        )}
        <p className="attribution note">
          Classical scholars wrote whole works on the wording differences between similar verses (
          <span lang="ar" dir="rtl" className="ar-inline-sm">
            المتشابه اللفظي
          </span>
          ); the tafsir above is shown as published.
        </p>
      </section>

      <section className="section reflect" id="reflect" aria-labelledby="reflect-h">
        <h2 id="reflect-h" className="section-title">
          Reflect
        </h2>
        <div className="reflect-grid">
          <div className="reflect-links">
            <p className="section-lede">Reflections by the QuranReflect community, on Quran.com:</p>
            <ul>
              {[ka, kb].map((k) => (
                <li key={k.key}>
                  <a href={`https://quran.com/${k.chapter.id}/${k.verse}/reflections`} target="_blank" rel="noopener">
                    Reflections on {k.key}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <PairNote a={ka.key} b={kb.key} />
        </div>
      </section>

    </div>
  );
}
