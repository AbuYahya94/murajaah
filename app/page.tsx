import { ContentAge } from "@/components/ContentAge";
import { MAX_AGE_MS, contentAcquiredAt } from "@/lib/cached";
import Link from "next/link";
import { servedChapters } from "@/lib/data";

// Rendered per request from the age-limited content cache (lib/cached.ts), so
// no stored HTML can outlive the 6-day content limit.
export const dynamic = "force-dynamic";

/**
 * Pairs the app's own comparison finds within Al-Baqarah. Notes were checked
 * against compareExact on live API data (18 Oct 2026); see docs/REPORT.md.
 */
const EXAMPLES: Array<[string, string, string]> = [
  ["2:48", "2:123", "Two words in swapped order, one phrase different"],
  ["2:51", "2:92", "Two phrases different, one vowel mark differs"],
  ["2:168", "2:208", "Two phrases different, one vowel mark differs"],
  ["2:47", "2:122", "Identical text, in two places"],
];

export default async function Home() {
  const chapters = await servedChapters();
  return (
    <>
      <ContentAge acquiredAt={contentAcquiredAt()} maxAgeMs={MAX_AGE_MS} />
      <div className="hero-band">
        <div className="wrap">
          <section className="hero">
            <p className="eyebrow">Qur&apos;an revision</p>
            <h1>Keep look-alike āyāt apart.</h1>
            <p>
              Many āyāt share most of their words and differ in one or two. Murāja‘ah puts two of them side by side, marks the words that differ, and keeps a private list
              of what you want to review again.
            </p>
            <div className="chips">
              <Link className="btn btn-primary" prefetch={false} href="/compare/2:48/2:123">
                See an example: 2:48 and 2:123
              </Link>
              <Link prefetch={false} className="btn" href="/surah/2">
                Read Al-Baqarah
              </Link>
            </div>
          </section>
        </div>
      </div>
      <div className="wrap">
        <section className="section" aria-labelledby="surahs">
          <h2 id="surahs" className="eyebrow">
            Surahs
          </h2>
          <ul className="grid" role="list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {chapters.map((c) => (
              <li key={c.id}>
                <Link prefetch={false} className="surah-card" href={`/surah/${c.id}`}>
                  <span className="surah-num">{c.id}</span>
                  <span>
                    <strong>{c.name}</strong>
                    <br />
                    <span className="muted">
                      {c.meaning} · {c.verses} āyāt
                    </span>
                  </span>
                  <span className="ar" lang="ar" dir="rtl">
                    {c.nameArabic}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="muted" style={{ marginTop: "0.75rem", fontSize: "0.9rem" }}>
            This demo serves the surahs available in Quran Foundation&apos;s pre-live Content API: Al-Fatihah and Al-Baqarah.
          </p>
        </section>

        <section className="section" aria-labelledby="examples">
          <h2 id="examples" className="eyebrow">
            Pairs to start with
          </h2>
          <ul className="grid" role="list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {EXAMPLES.map(([a, b, note]) => (
              <li key={a + b}>
                <Link prefetch={false} className="surah-card example-card" href={`/compare/${a}/${b}`}>
                  <span className="pair">
                    {a} <span className="muted">and</span> {b}
                  </span>
                  <span className="muted">{note}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="muted" style={{ marginTop: "0.75rem", fontSize: "0.9rem" }}>
            Found by this app&apos;s own word comparison across Al-Baqarah. The comparison is textual; each page shows exactly what differs.
          </p>
        </section>

        <section className="section" aria-labelledby="how">
          <h2 id="how" className="eyebrow">
            How it works
          </h2>
          <div className="steps">
            <div className="card step">
              <h3>Read</h3>
              <p className="muted">Each āyah is shown exactly as the API returns it, in the KFGQPC Hafs script, with an optional translation and recitation.</p>
            </div>
            <div className="card step">
              <h3>Compare</h3>
              <p className="muted">Pick any two āyāt. The words that differ are marked in both; the comparison is textual and computed when you open it.</p>
            </div>
            <div className="card step">
              <h3>Review again</h3>
              <p className="muted">Save āyāt and confusion pairs, then rehearse them from memory. The list is kept in this browser, not on a server.</p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
