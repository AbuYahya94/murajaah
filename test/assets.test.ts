import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/**
 * Quran Foundation's terms do not allow API content to be stored beyond the
 * age limit, and screenshots of the app contain API Qur'an text. So no
 * screenshot may be committed. The only images allowed in git are the brand
 * artwork (outlined wordmark, icons, a brand-only share image), none of which
 * contains Qur'anic text. Screenshots are generated locally with
 * `pnpm screenshots` into git-ignored folders.
 */
const ALLOWED = [/^public\/brand\/[^/]+\.(png|svg)$/, /^public\/og\.png$/, /^app\/apple-icon\.png$/, /^app\/favicon\.ico$/, /^app\/icon\.svg$/];
const IMAGE = /\.(png|jpe?g|webp|gif|avif|ico|bmp|tiff?)$/i;

describe("committed assets", () => {
  it("contain no screenshots or other images outside the brand allowlist", () => {
    const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean);
    const offenders = files.filter((f) => IMAGE.test(f) && !ALLOWED.some((re) => re.test(f)));
    expect(offenders).toEqual([]);
  });

  it("keep screenshot folders ignored", () => {
    const ignored = execFileSync("git", ["check-ignore", "docs/screenshots/x.png", "docs/design-refs/x.png"], { encoding: "utf8" });
    expect(ignored.trim().split("\n")).toEqual(["docs/screenshots/x.png", "docs/design-refs/x.png"]);
  });
});
