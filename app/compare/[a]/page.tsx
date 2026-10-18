import { ContentAge } from "@/components/ContentAge";
import { MAX_AGE_MS, contentAcquiredAt } from "@/lib/cached";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { VerseCard } from "@/components/VerseCard";
import { suggestSimilar } from "@/lib/compare/compare";
import { resolveKey, servedChapters } from "@/lib/data";
import { verseBundle, wholeChapter } from "@/lib/verses";

// Rendered per request from the age-limited content cache (lib/cached.ts), so
// no stored HTML can outlive the 6-day content limit.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ a: string }> }): Promise<Metadata> {
  return { title: `Compare ${decodeURIComponent((await params).a)}` };
}

export default async function PickPartner({ params }: { params: Promise<{ a: string }> }) {
  const k = await resolveKey((await params).a);
  if (!k) notFound();
  const [bundle, pool, chapters] = await Promise.all([verseBundle(k.chapter, k.verse), wholeChapter(k.chapter), servedChapters()]);
  if (!bundle) notFound();
  // Computed now, over the surah the server already holds; nothing precomputed or stored.
  const suggestions = suggestSimilar(bundle.verse, pool);

  return (
    <div className="wrap wrap-read">
      <ContentAge acquiredAt={contentAcquiredAt()} maxAgeMs={MAX_AGE_MS} />
      <header style={{ margin: "2rem 0 1rem", display: "grid", gap: "0.5rem" }}>
        <p className="eyebrow">Compare</p>
        <h1 style={{ fontSize: "1.6rem" }}>Compare {k.key} with another āyah</h1>
      </header>

      <VerseCard verse={bundle.verse} chapter={k.chapter} translation={bundle.translation} audio={bundle.audio} />

      <section className="section" aria-labelledby="sugg-h">
        <h2 id="sugg-h" className="eyebrow">
          Similar wording in {k.chapter.name}
        </h2>
        {suggestions.length > 0 ? (
          <>
            <ul className="chips" role="list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {suggestions.map((s) => (
                <li key={s.key}>
                  <Link className="btn" prefetch={false} href={`/compare/${k.key}/${s.key}`}>
                    {s.key} <span className="muted">· {s.shared} words in common</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="attribution" style={{ marginTop: "0.6rem" }}>
              Found by counting shared words, in order, against every āyah of this surah when you opened the page.
            </p>
          </>
        ) : (
          <p className="muted">No āyah in this surah shares most of its wording with {k.key}. You can still pick any āyah below.</p>
        )}
      </section>

      <section className="section" aria-labelledby="pick-h">
        <h2 id="pick-h" className="eyebrow">
          Choose an āyah
        </h2>
        <form className="picker" action="/compare/go" method="get">
          <input type="hidden" name="a" value={k.key} />
          <label className="field">
            Surah
            <select name="chapter" defaultValue={k.chapter.id}>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id}. {c.name} ({c.verses})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Āyah
            <input name="verse" type="number" inputMode="numeric" min={1} max={286} required defaultValue={k.verse === 1 ? 2 : 1} />
          </label>
          <button className="btn btn-primary" type="submit">
            Compare
          </button>
        </form>
      </section>
    </div>
  );
}
