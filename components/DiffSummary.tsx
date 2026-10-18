import type { Difference, ExactComparison } from "@/lib/compare/exact";
import type { Verse } from "@/lib/types";

const TAG: Record<Difference["type"] | "swapped", string> = {
  swapped: "Order swapped",
  moved: "Different place",
  changed: "Different words",
  added: "Only in one",
  vowels: "Vowels differ",
};

function Ar({ verse, ps }: { verse: Verse; ps: number[] }) {
  const set = new Set(ps);
  return (
    <span className="ar-inline" lang="ar" dir="rtl" translate="no">
      {verse.words
        .filter((w) => set.has(w.p))
        .map((w) => w.t)
        .join(" ")}
    </span>
  );
}

/** A moved word that is not written identically in both: say how, with both forms. */
function AlsoDiffers({ d, a, b }: { d: Difference; a: Verse; b: Verse }) {
  if (!d.detail) return null;
  // The space must sit OUTSIDE .also: it is an inline-flex container, which drops leading whitespace.
  return (
    <>
      {" "}
      <span className="also">
        {d.detail === "vowels" ? "and its vowels differ:" : "and a letter differs:"}
        <span className="pair-key">{a.key}</span> <Ar verse={a} ps={d.a} /> <span className="pair-key">{b.key}</span> <Ar verse={b} ps={d.b} />
      </span>
    </>
  );
}

/**
 * Plain-language list of the differences, in reading order. Two moved words
 * that trade places with each other are reported once, as an order swap.
 */
export function DiffSummary({ cmp, a, b }: { cmp: ExactComparison; a: Verse; b: Verse }) {
  if (cmp.identical) return <p className="diff-headline">Identical text: every word and vowel is the same.</p>;
  const items: Array<{ type: keyof typeof TAG; body: React.ReactNode; key: string }> = [];
  const moved = cmp.differences.filter((d) => d.type === "moved");
  const used = new Set<Difference>();
  for (const d of cmp.differences) {
    if (used.has(d)) continue;
    used.add(d);
    const key = `${d.type}-${d.a.join(".")}-${d.b.join(".")}`;
    if (d.type === "moved") {
      // A partner that crosses this word in the opposite direction makes a swap.
      const partner = moved.find((m) => !used.has(m) && (m.a[0]! - d.a[0]!) * (m.b[0]! - d.b[0]!) < 0);
      if (partner) {
        used.add(partner);
        items.push({
          type: "swapped",
          key,
          body: (
            <>
              <Ar verse={a} ps={d.a} /> and <Ar verse={a} ps={partner.a} /> come in the opposite order
              <AlsoDiffers d={d} a={a} b={b} />
              <AlsoDiffers d={partner} a={a} b={b} />
            </>
          ),
        });
      } else {
        items.push({
          type: "moved",
          key,
          body: (
            <>
              <Ar verse={a} ps={d.a} /> is word {d.a[0]} in {a.key} and word {d.b[0]} in {b.key}
              <AlsoDiffers d={d} a={a} b={b} />
            </>
          ),
        });
      }
    } else if (d.type === "changed" || d.type === "vowels") {
      items.push({
        type: d.type,
        key,
        body: (
          <span className="pair-lines">
            <span>
              <span className="pair-key">{a.key}</span> <Ar verse={a} ps={d.a} />
            </span>
            <span>
              <span className="pair-key">{b.key}</span> <Ar verse={b} ps={d.b} />
            </span>
          </span>
        ),
      });
    } else {
      const inA = d.a.length > 0;
      items.push({
        type: "added",
        key,
        body: (
          <>
            <Ar verse={inA ? a : b} ps={inA ? d.a : d.b} /> appears only in {inA ? a.key : b.key}
          </>
        ),
      });
    }
  }
  const headline = cmp.sameLetters
    ? "Same letters in the same order; some vowels or marks differ."
    : `${items.length} ${items.length === 1 ? "difference" : "differences"}; everything else is word for word the same.`;
  return (
    <div className="diff-summary">
      <p className="diff-headline">{headline}</p>
      <ul className="diff-list">
        {items.map((it) => (
          <li key={it.key}>
            <span className={`tag tag-${it.type === "swapped" ? "moved" : it.type}`}>{TAG[it.type]}</span>
            <span>{it.body}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Legend({ kinds }: { kinds: Set<string> }) {
  const all: Array<[string, string]> = [
    ["moved", "Same word, different place"],
    ["changed", "Different word"],
    ["added", "Only in this āyah"],
    ["vowels", "Same letters, different vowels or marks"],
  ];
  const shown = all.filter(([k]) => kinds.has(k));
  if (shown.length === 0) return null;
  return (
    <ul className="legend" aria-label="Legend">
      {shown.map(([k, label]) => (
        <li key={k}>
          <span className={`swatch d-${k}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
