import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { MiniPlayer } from "@/components/MiniPlayer";
import { Nav } from "@/components/Nav";
import { OfflineNotice } from "@/components/OfflineNotice";
import "./globals.css";

// Self-hosted at build time by next/font: no runtime request to Google.
const figtree = Figtree({ subsets: ["latin", "latin-ext"], variable: "--font-figtree", display: "swap" });

/** Set NEXT_PUBLIC_SITE_URL on deploy so share previews use absolute URLs. */
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const DESCRIPTION = "Compare look-alike āyāt word by word, see exactly what differs, and rehearse them from memory. Al-Fatihah and Al-Baqarah, built on Quran Foundation APIs.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Murāja‘ah · Qur'an revision", template: "%s · Murāja‘ah" },
  description: DESCRIPTION,
  robots: { index: false },
  openGraph: {
    type: "website",
    siteName: "Murāja‘ah",
    title: "Murāja‘ah · Keep look-alike āyāt apart",
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "The Murāja‘ah wordmark beside an abstract diagram of two āyāt: soft word shapes, two that swap places and one that changes." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Murāja‘ah · Keep look-alike āyāt apart",
    description: DESCRIPTION,
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1f2125" },
  ],
};

/** Applies the saved reading preferences before first paint (no layout shift). */
const prefsScript = `try{var p=JSON.parse(localStorage.getItem("murajaah:prefs:v1")||"{}"),d=document.documentElement.dataset;d.translation=p.translation===false?"off":"on";d.density=p.density==="compact"?"compact":"comfortable"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={figtree.variable} data-translation="on" data-density="comfortable" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prefsScript }} />
        <link rel="preconnect" href="https://verses.quran.foundation" crossOrigin="anonymous" />
        <link rel="preload" href="https://verses.quran.foundation/fonts/quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="site-header">
          <div className="wrap">
            <Brand />
            <Nav />
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            <p className="footer-line">
              Built on Quran Foundation APIs · An <a href="https://inheritingislam.com">Inheriting Islam</a> project · Built by Hamza Abdul-Tawwaab
            </p>
            <p>
              Quran data provided by <a href="https://quran.foundation">Quran.Foundation</a>. Qur&apos;an text (KFGQPC Hafs script), the Saheeh International translation and Mishari
              Rashid al-‘Afasy&apos;s recitation are served by the Quran Foundation Content API; Quran fonts provided by Quran Foundation. Each remains under its owners&apos; terms.
            </p>
            <p>
              Not an official Quran.com or Quran Foundation product. No accounts, analytics or tracking. <Link prefetch={false} href="/privacy">Privacy</Link> ·{" "}
              <Link prefetch={false} href="/terms">Terms</Link>
            </p>
          </div>
        </footer>
        <MiniPlayer />
        <OfflineNotice />
      </body>
    </html>
  );
}
