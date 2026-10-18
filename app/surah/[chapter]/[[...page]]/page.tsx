import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ayah } from "@/components/Ayah";
import { Icon } from "@/components/Icon";
import { PlayButton } from "@/components/PlayButton";
import { RECITER } from "@/components/VerseCard";
import { ReviewToggle } from "@/components/ReviewToggle";
import { TranslationToggle } from "@/components/TranslationToggle";
import { chapterOr404, servedChapters } from "@/lib/data";
import { getAudioBlock, getChapterTranslation, getVerseBlock } from "@/lib/cached";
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

  // Three upstream calls at most, all cached for a day and shared with other routes.
  const [verses, translation, audio] = await Promise.all([
    getVerseBlock(chapter.id, p),
    getChapterTranslation(chapter.id),
    getAudioBlock(chapter.id, p).catch(() => ({}) as Record<string, string>),
  ]);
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
        <TranslationToggle />
        <p className="attribution translation-block">{translation.name || "Saheeh International"}</p>
      </div>

      <ol className="verses" aria-label={`${chapter.name}, āyāt ${from} to ${to}`}>
        {verses.map((v) => (
          <li key={v.key} className="verse" id={`v${v.n}`}>
            <div className="verse-bar">
              <a className="verse-key" href={`#v${v.n}`} aria-label={`Āyah ${v.key}`}>
                {v.key}
              </a>
              <PlayButton verseKey={v.key} src={audio[v.key]} reciter={RECITER} />
              <ReviewToggle verseKey={v.key} />
              <span className="spacer" />
              <Link className="btn" prefetch={false} href={`/compare/${v.key}`} aria-label={`Compare ${v.key} with another āyah`}>
                <Icon name="compare" />
                Compare
              </Link>
            </div>
            <Ayah verse={v} />
            <div className="translation-block">
              <p className="translation" lang="en" translate="no">
                {translation.texts[v.n - 1]}
              </p>
            </div>
          </li>
        ))}
      </ol>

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
      <p className="attribution">Recitation: {RECITER}. Audio loads only when you press play.</p>
    </div>
  );
}
