import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <article className="wrap wrap-read prose">
      <header className="page-head">
        <p className="eyebrow">Privacy</p>
        <h1>What this app knows about you</h1>
        <p className="muted">Last updated 18 October 2026.</p>
      </header>

      <h2>No accounts, no analytics, no tracking</h2>
      <p>Murāja‘ah has no sign-in, sets no cookies, and runs no analytics or advertising code. It does not build profiles.</p>

      <h2>What is stored, and where</h2>
      <ul>
        <li>
          <strong>In your browser (localStorage):</strong> your review list (āyah references such as 2:48, or pairs such as 2:48 and 2:123, with the dates you added
          or revised them) and your reading preferences (translation on or off, density, hide text in review). It stays on this device until you remove it or clear your
          browser data.
        </li>
        <li>
          <strong>On the server:</strong> nothing about you. Qur&apos;an content from the Quran Foundation API is kept in server memory for at most six days, as their
          terms require; it contains no personal data.
        </li>
      </ul>

      <h2>What leaves your browser</h2>
      <ul>
        <li>
          <strong>Page addresses.</strong> Visiting a page sends its address to this site, for example <code>/compare/2:48/2:123</code>.
        </li>
        <li>
          <strong>Your review list&apos;s references.</strong> To show the text of saved āyāt, the review page asks this site for them by reference, for example{" "}
          <code>/api/verses?keys=2:48,2:123</code>. Pressing play asks <code>/api/audio?key=2:48</code>.
        </li>
        <li>
          <strong>Server logs.</strong> Like any web server, the host may log these addresses with your IP address and browser details for operation and security. This
          app does not read those logs for anything else, and does not combine them with anything.
        </li>
        <li>
          <strong>Third parties.</strong> Your browser loads the Qur&apos;an font from Quran Foundation&apos;s CDN (verses.quran.foundation) and, when you press play, the
          recitation from verses.quran.com. Those services see your IP address and the file requested, under Quran Foundation&apos;s own policies. The site sends only the
          origin as referrer.
        </li>
      </ul>

      <h2>Your choices</h2>
      <p>
        Remove items from the review list at any time, or clear this site&apos;s data in your browser settings to delete everything it stored. There is nothing to delete
        on the server.
      </p>

      <h2>Contact</h2>
      <p>
        Murāja‘ah is an <a href="https://inheritingislam.com">Inheriting Islam</a> project, built by Hamza Abdul-Tawwaab. Questions about this policy can be sent
        through the contact details on inheritingislam.com.
      </p>
      <p>
        See also the <Link href="/terms">terms of use</Link>.
      </p>
    </article>
  );
}
