import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ayah } from "@/components/Ayah";
import { Icon } from "@/components/Icon";
import { PlayButton } from "@/components/PlayButton";
import { RECITER } from "@/components/VerseCard";
import { ReviewToggle } from "@/components/ReviewToggle";
import { DensityControl } from "@/components/ReadingPrefs";
import { TranslationToggle } from "@/components/TranslationToggle";
import { suggestSimilar } from "@/lib/compare/compare";
import { chapterOr404, servedChapters } from "@/lib/data";
import { getAudioBlock, getChapterTranslation, getVerse, getVerseBlock, getVerses } from "@/lib/cached";
import { VERSE_BLOCK } from "@/lib/qf/content";

export const revalidate = 86400;
export const dynamicParams = false;

type Params = { chapter: string; page?: string[] };

export async function generateStaticParams(): Promise<Params[]> {
  const out: Params[] = [];
  for (const c of await servedChapters()) {
    out.push({ chapter: String(c.id), page: [] });
    for (let p = 2; p <= Math.ceil(c.verses / VERSE_BLOCK); p++) out.push({ chapter: String(c.id), page: [String(p)] });
  }
  return out;
}

function parsePage(page: string[] | undefined): number {
  if (!page || page.length === 0) return 1;
  if (page.length !== 1 || !/^\d+$/.test(page[0]!)) notFound();
  return Number(page[0]);
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { chapter, page } = await params;
  const c = await chapterOr404(Number(chapter));
  const p = parsePage(page);
  const from = (p - 1) * VERSE_BLOCK + 1;
  return { title: `${c.name} ${c.id}:${from}–${Math.min(c.verses, from + VERSE_BLOCK - 1)}` };
}

export default async function SurahPage({ params }: { params: Promise<Params> }) {
  const { chapter: raw, page } = await params;
  const chapter = await chapterOr404(Number(raw));
  const p = parsePage(page);
  const pages = Math.ceil(chapter.verses / VERSE_BLOCK);
  if (p < 1 || p > pages) notFound();

  // All cached and shared with other routes: the surah's verse blocks, its translation, one audio block.
  const [verses, translation, audio, whole, opening] = await Promise.all([
    getVerseBlock(chapter.id, p),
    getChapterTranslation(chapter.id),
    getAudioBlock(chapter.id, p).catch(() => ({}) as Record<string, string>),
    getVerses(chapter.id, 1, chapter.verses),
    // The basmala before a surah is shown from the API's own text of 1:1, never typed.
    p === 1 && chapter.bismillahPre ? getVerse(1, 1) : Promise.resolve(null),
  ]);
  // Look-alikes within the surah, computed now from data already held.
  const similar = new Map(verses.map((v) => [v.key, suggestSimilar(v, whole, { limit: 1 })[0]]));
  const from = verses[0]?.n ?? 1;
  const to = verses[verses.length - 1]?.n ?? from;
  const href = (n: number) => (n === 1 ? `/surah/${chapter.id}` : `/surah/${chapter.id}/${n}`);

  return (
    <div className="wrap wrap-read">
      <header className="surah-head">
        <div className="surah-name-ar" lang="ar" dir="rtl">
          {chapter.nameArabic}
        </div>
        <div>
          <h1>
            {chapter.id}. {chapter.name} <span className="meaning">{chapter.meaning}</span>
          </h1>
          <p className="surah-meta">
            {chapter.place} · {chapter.verses} āyāt · showing {from}–{to}
          </p>
        </div>
      </header>

      <div className="toolbar">
        <div className="toolbar-group">
          <TranslationToggle />
          <DensityControl />
        </div>
        <form className="goto" action="/surah/go" method="get">
          <input type="hidden" name="chapter" value={chapter.id} />
          <label>
            <span className="sr-only">Go to āyah number, 1 to {chapter.verses}</span>
            <input name="verse" type="number" inputMode="numeric" min={1} max={chapter.verses} placeholder="Āyah" required />
          </label>
          <button className="btn btn-quiet" type="submit">
            Go
          </button>
        </form>
      </div>

      {opening ? (
        <p className="basmala" lang="ar" dir="rtl" translate="no">
          {opening.words.map((w) => w.t).join(" ")}
        </p>
      ) : null}

      <ol className="verses" aria-label={`${chapter.name}, āyāt ${from} to ${to}`}>
        {verses.map((v) => {
          const s = similar.get(v.key);
          return (
            <li key={v.key} className="verse" id={`v${v.n}`}>
              <div className="verse-bar">
                <a className="verse-key" href={`#v${v.n}`} aria-label={`Āyah ${v.key}`}>
                  {v.key}
                </a>
                <PlayButton verseKey={v.key} src={audio[v.key]} reciter={RECITER} />
                <ReviewToggle verseKey={v.key} />
                <span className="spacer" />
                {s ? (
                  <Link className="similar-chip" prefetch={false} href={`/compare/${v.key}/${s.key}`} aria-label={`Similar wording: compare ${v.key} with ${s.key}`}>
                    Similar: {s.key}
                  </Link>
                ) : null}
                <details className="menu">
                  <summary className="icon-btn" aria-label={`More for ${v.key}`} title="More">
                    <Icon name="more" />
                  </summary>
                  <div className="menu-items">
                    <Link prefetch={false} href={`/compare/${v.key}`}>
                      <Icon name="compare" /> Compare with another āyah…
                    </Link>
                  </div>
                </details>
              </div>
              <Ayah verse={v} />
              <div className="translation-block">
                <p className="translation" lang="en" translate="no">
                  {translation.texts[v.n - 1]}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="attribution">Translation: {translation.name || "Saheeh International"}. Recitation: {RECITER}; audio loads only when you press play.</p>

      <nav className="pager" aria-label="Āyāt pages">
        {p > 1 ? (
          <Link prefetch={false} className="btn" href={href(p - 1)}>
            <Icon name="arrowLeft" />
            Āyāt {(p - 2) * VERSE_BLOCK + 1}–{(p - 1) * VERSE_BLOCK}
          </Link>
        ) : (
          <span />
        )}
        <span className="muted">
          Page {p} of {pages}
        </span>
        {p < pages ? (
          <Link prefetch={false} className="btn" href={href(p + 1)}>
            Āyāt {p * VERSE_BLOCK + 1}–{Math.min(chapter.verses, (p + 1) * VERSE_BLOCK)}
            <Icon name="arrowRight" />
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}
