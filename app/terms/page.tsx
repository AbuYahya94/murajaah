import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms of use" };

export default function Terms() {
  return (
    <article className="wrap wrap-read prose">
      <header className="page-head">
        <p className="eyebrow">Terms</p>
        <h1>Terms of use</h1>
        <p className="muted">Effective 18 October 2026.</p>
      </header>

      <h2>What this is</h2>
      <p>
        Murāja‘ah is a free revision aid for people who memorize the Qur&apos;an. It is an <a href="https://inheritingislam.com">Inheriting Islam</a> project built by
        Hamza Abdul-Tawwaab. It is not an official Quran.com or Quran Foundation product.
      </p>

      <h2>Qur&apos;an content</h2>
      <p>
        The Qur&apos;an text, the Saheeh International translation, the recitation by Mishari Rashid al-‘Afasy and the Quran font are provided by Quran Foundation and
        their owners and are shown here unmodified, under the{" "}
        <a href="https://api-docs.quran.foundation/legal/developer-terms/">Quran Foundation Developer Terms</a>. They are not covered by this app&apos;s code license and
        may not be copied out of this app as data.
      </p>

      <h2>The comparison</h2>
      <p>
        Comparisons are textual: they show which words differ between two āyāt, word for word. They are computed by software and are not tafsir, rulings or a scholarly
        review. Suggested similar āyāt are found automatically within the same surah and may miss look-alikes elsewhere in the Qur&apos;an.
      </p>

      <h2>No warranty</h2>
      <p>
        The app is provided as is, without warranty. Always check your memorization against a printed Mushaf and a qualified teacher. Availability depends on the Quran
        Foundation API; when fresh content cannot be fetched, the app shows an error rather than old content.
      </p>

      <h2>Your data</h2>
      <p>
        See the <Link href="/privacy">privacy policy</Link>. In short: no accounts, cookies, analytics or tracking. Your review list stays in your browser, and verse references in page addresses can appear in the host&apos;s access logs.
      </p>

      <h2>Source code</h2>
      <p>The source code is released under the MIT license. That license covers the code only, not the Qur&apos;an content described above.</p>
    </article>
  );
}
