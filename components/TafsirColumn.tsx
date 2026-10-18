import { Fragment } from "react";
import { findMentions, parseTafsir, type Block, type Match } from "@/lib/tafsir/parse";
import type { Tafsir, TafsirResource, Verse } from "@/lib/types";

const PREVIEW_BLOCKS = 4;

function RunText({ text, matches, idFor }: { text: string; matches: Match[]; idFor: (m: Match) => string | undefined }) {
  if (matches.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  matches
    .sort((a, b) => a.start - b.start)
    .forEach((m, i) => {
      parts.push(<Fragment key={`t${i}`}>{text.slice(at, m.start)}</Fragment>);
      parts.push(
        <mark key={`m${i}`} className="mention" id={idFor(m)}>
          {text.slice(m.start, m.end)}
        </mark>,
      );
      at = m.end;
    });
  parts.push(<Fragment key="end">{text.slice(at)}</Fragment>);
  return <>{parts}</>;
}

function BlockView({ block, bi, matches, idFor }: { block: Block; bi: number; matches: Match[]; idFor: (m: Match) => string | undefined }) {
  const runs = block.runs.map((r, ri) => {
    const ms = matches.filter((m) => m.block === bi && m.run === ri);
    return r.arabic ? (
      <span key={ri} className="tafsir-ar" lang="ar" dir="rtl">
        <RunText text={r.text} matches={ms} idFor={idFor} />
      </span>
    ) : (
      <Fragment key={ri}>
        <RunText text={r.text} matches={ms} idFor={idFor} />
      </Fragment>
    );
  });
  if (block.kind === "heading") return <h4 className="tafsir-h">{runs}</h4>;
  if (block.kind === "quote") return <p className="tafsir-quote">{runs}</p>;
  return <p>{runs}</p>;
}

/**
 * One āyah's tafsir, verbatim. Long passages start collapsed; following a
 * "find" link into the collapsed part opens it (browsers expand <details> on
 * fragment navigation). Occurrences of the differing words (`terms`,
 * the API's own words from the diff) are marked by exact normalized match, as
 * a way to jump to where the tafsir mentions them; nothing is interpreted.
 */
export function TafsirColumn({ verse, tafsir, resource, terms, idPrefix }: { verse: Verse; tafsir: Tafsir; resource: TafsirResource | undefined; terms: string[]; idPrefix: string }) {
  const blocks = parseTafsir(tafsir.html);
  const matches = findMentions(blocks, terms);
  const firstOf = new Map<number, Match>();
  for (const m of matches) if (!firstOf.has(m.term)) firstOf.set(m.term, m);
  const idFor = (m: Match) => (firstOf.get(m.term) === m ? `${idPrefix}-t${m.term}` : undefined);
  const arabic = resource?.language === "arabic";
  const others = tafsir.covers.filter((k) => k !== verse.key);
  const counts = terms.map((_, t) => matches.filter((m) => m.term === t).length);

  return (
    <article className="tafsir-col" aria-labelledby={`${idPrefix}-h`}>
      <header className="tafsir-head">
        <h3 id={`${idPrefix}-h`}>{verse.key}</h3>
        <p className="attribution">
          {resource?.name ?? tafsir.name}
          {resource?.author ? ` · ${resource.author}` : ""}
        </p>
        {others.length > 0 && <p className="tafsir-covers">This passage explains {tafsir.covers.join(" and ")} together.</p>}
      </header>

      <div className="mentions" aria-label="Differing words in this tafsir">
        <span className="mentions-label">Find in tafsir:</span>
        {terms.some((_, t) => counts[t]) ? (
          terms.map((term, t) =>
            counts[t] ? (
              <a key={t} className="mention-chip" href={`#${idPrefix}-t${t}`} aria-label={`${term}, ${counts[t]} ${counts[t] === 1 ? "mention" : "mentions"}, jump to the first`}>
                <span lang="ar" dir="rtl" className="ar-chip">
                  {term}
                </span>{" "}
                <span className="mention-count">×{counts[t]}</span>
              </a>
            ) : null,
          )
        ) : (
          <span className="mentions-none">none of the differing words appear in this passage (exact match)</span>
        )}
        {terms.some((_, t) => counts[t]) && terms.some((_, t) => !counts[t]) ? (
          <span className="mentions-none">
            not mentioned:{" "}
            {terms
              .filter((_, t) => !counts[t])
              .map((term, i) => (
                <span key={i} lang="ar" dir="rtl" className="ar-chip">
                  {term}{" "}
                </span>
              ))}
          </span>
        ) : null}
      </div>

      {blocks.length === 0 ? (
        <p className="muted">This tafsir has no text for {verse.key}.</p>
      ) : (
        <div className={`tafsir-text${arabic ? " is-ar" : ""}`} lang={arabic ? "ar" : "en"} dir={arabic ? "rtl" : "ltr"} translate="no">
          {blocks.slice(0, PREVIEW_BLOCKS).map((b, i) => (
            <BlockView key={i} block={b} bi={i} matches={matches} idFor={idFor} />
          ))}
          {blocks.length > PREVIEW_BLOCKS && (
            <details className="tafsir-more">
              <summary>
                <span>Continue reading</span>
              </summary>
              {blocks.slice(PREVIEW_BLOCKS).map((b, i) => (
                <BlockView key={i} block={b} bi={i + PREVIEW_BLOCKS} matches={matches} idFor={idFor} />
              ))}
            </details>
          )}
        </div>
      )}
    </article>
  );
}
