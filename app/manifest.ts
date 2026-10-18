import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Murāja‘ah · Qur'an revision",
    short_name: "Murāja‘ah",
    description: "Compare look-alike āyāt word by word and rehearse them from memory. Built on Quran Foundation APIs.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf8f3",
    theme_color: "#1b3152",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
