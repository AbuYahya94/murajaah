import type { Metadata } from "next";
import Link from "next/link";
import { DeleteMyData } from "@/components/DeleteMyData";

export const metadata: Metadata = { title: "Privacy policy" };

/*
 * Items in [square brackets] are facts that could not be verified yet (for
 * example the postal address, or Cloudflare's own edge-log retention). They
 * are left visible on purpose rather than invented.
 */
export default function Privacy() {
  return (
    <article className="wrap wrap-read prose">
      <header className="page-head">
        <p className="eyebrow">Privacy</p>
        <h1>Privacy policy</h1>
        <p className="muted">Effective date: 18 October 2026 (also the date of the last revision).</p>
      </header>

      <p>
        Murāja‘ah (&quot;the app&quot;) is a Qur&apos;an revision aid provided by Hamza Abdul-Tawwaab as an <a href="https://inheritingislam.com">Inheriting Islam</a>{" "}
        project (&quot;we&quot;). It uses the Quran Foundation (&quot;QF&quot;) APIs to show content from the ecosystem behind Quran.com and QuranReflect. It is an
        independent product, not an official application of Quran Foundation, Quran.com or QuranReflect.
      </p>

      <h2>1. What we collect and why</h2>
      <p>We have no accounts and no sign-in, set no cookies, and run no analytics or advertising code.</p>
      <ul>
        <li>
          <strong>Your review list, notes and reading preferences.</strong> The āyāt and pairs you save, the dates you added or revised them, the private
          notes you write on pairs, and your settings (translation, density, hide text). <em>Where:</em> only in your browser&apos;s local storage. <em>Why:</em> the Review page and your reading settings. We do not
          receive or keep this list.
        </li>
        <li>
          <strong>Verse references in requests.</strong> Pages and requests name āyāt in their addresses, for example <code>/compare/2:48/2:123</code>, and the Review
          page asks <code>/api/verses?keys=2:48,2:123</code> (and <code>/api/audio?key=2:48</code> when you press play). <em>Why:</em> to return the text and audio you
          asked for. The app uses them only to answer the request and does not store them.
        </li>
        <li>
          <strong>Technical request data.</strong> The app runs on Cloudflare Workers. Cloudflare processes each request (including your IP address, the requested
          address, which can contain the verse references above, and browser details) to deliver it and protect it from abuse, under its own privacy policy. The
          app&apos;s own logs (Workers Logs) are set to record errors only, not every request, and Cloudflare keeps them for 7 days on the Workers Paid plan (3 days
          on Free) <a href="https://developers.cloudflare.com/workers/observability/logs/workers-logs/">(source)</a>. We do not use them for anything else, combine
          them with other data, or use them to identify you. How long Cloudflare keeps its own network logs is set out in Cloudflare&apos;s privacy policy, linked above.
        </li>
        <li>
          <strong>Qur&apos;an content.</strong> Text, translation and audio references are fetched from QF&apos;s Content API by our server with an app credential. No
          personal data is sent to QF in that process. We keep that content in server memory for at most six days, as QF&apos;s terms require.
        </li>
      </ul>

      <h2>2. What we never do</h2>
      <ul>
        <li>We do not use any data to build advertising profiles.</li>
        <li>We do not sell, rent, mine or repurpose any data beyond the features described here.</li>
        <li>We do not use anything you create or save to train AI models.</li>
      </ul>

      <h2>3. Religious information</h2>
      <p>
        Information about a person&apos;s religious practice is sensitive personal data under the GDPR and similar laws. Which āyāt you revise could reveal something
        about your practice, so the app keeps your list on your device and does not collect it. If we ever offer saving it to an account, we will ask for your explicit,
        opt-in consent first, separately from these terms.
      </p>

      <h2>4. Who else is involved (sub-processors)</h2>
      <ul>
        <li>
          <strong>Cloudflare</strong>: hosts the app on Cloudflare Workers, keeps the error logs described above, and stores the cached Qur&apos;an content (Workers KV,
          at most six days). Privacy policy: <a href="https://www.cloudflare.com/privacypolicy/">cloudflare.com/privacypolicy</a>.
        </li>
        <li>
          <strong>Quran Foundation</strong>: provides the Content API. Your browser also loads the Qur&apos;an font from QF&apos;s CDN (verses.quran.foundation) and,
          when you press play, the recitation from verses.quran.com. These services see your IP address and the file requested. Privacy policy:{" "}
          <a href="https://quran.com/privacy">quran.com/privacy</a>.
        </li>
      </ul>
      <p>
        Our use of Cloudflare is covered by Cloudflare&apos;s customer terms and data processing addendum. Anyone we work with is
        required to respect Islamic content guidelines and must not misuse Qur&apos;anic text from the QF platform.
      </p>

      <h2>5. Security</h2>
      <ul>
        <li>All traffic is served over HTTPS (TLS). The app stores no user data on the server; Cloudflare holds its logs and KV data under its own security programme.</li>
        <li>Hamza Abdul-Tawwaab holds the app&apos;s Quran Foundation credential, which is rotated at least every 90 days. Access to the hosting account is limited to the Inheriting Islam team, and multi-factor authentication is used on the accounts that manage this app.</li>
        <li>The QF client secret lives only in server environment variables, is never sent to browsers, and is rotated at least every 90 days and immediately after any suspected exposure.</li>
        <li>We respond to security incidents within 24 hours and report any affecting QF data to Quran Foundation within 24 hours. We hold ourselves to QF&apos;s Security Rule 6.9, which QF&apos;s developer privacy requirements reference.</li>
        <li>Report a security issue to hamza@inheritingislam.com with &quot;Security&quot; in the subject.</li>
      </ul>

      <h2>6. Your rights and choices</h2>
      <ul>
        <li><strong>See and correct your data:</strong> your whole list is on the Review page; remove or re-add items there at any time.</li>
        <li>
          <strong>Delete your data:</strong> use the button below. It removes everything this app stored in this browser. To ask for log entries to be deleted, email us.
        </li>
        <li>
          <strong>Connected accounts:</strong> the app does not connect to your Quran.com or QF account and holds no OAuth tokens for you, so there is nothing to revoke.
          QF&apos;s token revocation endpoint is documented at{" "}
          <a href="https://api-docs.quran.foundation/docs/oauth2_apis_versioned/1.0.0/revoke-o-auth-2-token/">api-docs.quran.foundation</a> for apps that do.
        </li>
      </ul>
      <DeleteMyData />

      <h2>7. How long we keep data</h2>
      <ul>
        <li>Your list stays in your browser until you delete it.</li>
        <li>The server keeps no user data, so there is no account data to retain. Deleting a Quran.com or QF account does not affect this app, which holds none of that account&apos;s data.</li>
        <li>Error logs: 7 days on Workers Paid, 3 on Free (Cloudflare Workers Logs), then deleted by Cloudflare. On request, we delete log entries we can identify within 30 days, and any copies in backups within 90 days.</li>
      </ul>

      <h2>8. Children</h2>
      <p>
        The app is not directed at children under 13 and has no sign-up, so it collects no account information from anyone. Parents may wish to use it alongside their
        child&apos;s teacher.
      </p>

      <h2>9. International transfers</h2>
      <p>
        The app is available worldwide and runs on Cloudflare&apos;s global network: each request is served from a Cloudflare data center near you, and the cached
        Qur&apos;an content is replicated across that network, so data may be processed outside your country. Where data such as access logs is transferred internationally,
        we rely on the EU Standard Contractual Clauses or an equivalent framework, and we comply with the data-protection and transfer laws that apply where our users
        live.
      </p>

      <h2>10. Changes and contact</h2>
      <p>
        If this policy changes materially, a notice will appear on the site and the effective date above will change. Privacy questions:{" "}
        <a href="mailto:hamza@inheritingislam.com">hamza@inheritingislam.com</a>. A postal address is available on request by email. We reply within 30 days.
      </p>
      <p>
        See also the <Link href="/terms">terms of use</Link>.
      </p>
    </article>
  );
}
