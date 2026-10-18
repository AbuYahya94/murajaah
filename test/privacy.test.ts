import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The privacy policy must stay consistent with what the app does and cover
 * QF's developer privacy checklist (docs/API-NOTES.md has the item-by-item map).
 */
const page = readFileSync(new URL("../app/privacy/page.tsx", import.meta.url), "utf8").replace(/\s+/g, " ");

describe("privacy policy", () => {
  it("does not contradict itself about server-side data", () => {
    expect(page).not.toMatch(/nothing about you/i);
    expect(page).not.toMatch(/never sent anywhere/i);
    expect(page).toMatch(/access logs/);
    expect(page).toMatch(/IP address/);
  });

  it.each([
    ["app name and QF APIs", /Murāja‘ah[\s\S]*Quran Foundation \(&quot;QF&quot;\) APIs/],
    ["Quran.com and QuranReflect", /Quran\.com and QuranReflect/],
    ["effective date", /Effective date: 18 October 2026/],
    ["no advertising profiles", /advertising profiles/],
    ["not sold, mined or repurposed", /sell, rent, mine or repurpose/],
    ["no AI training", /train AI models/],
    ["religious data is sensitive, opt-in consent", /sensitive personal data[\s\S]*opt-in consent/],
    ["hosting provider named, with its privacy policy", /Cloudflare[\s\S]*cloudflare\.com\/privacypolicy/],
    ["log retention stated with a source", /7 days on the Workers Paid plan[\s\S]*workers-logs/],
    ["hosting region stated", /Cloudflare&apos;s global network/],
    ["QF privacy policy link", /quran\.com\/privacy/],
    ["TLS", /TLS/],
    ["secret rotation cadence", /rotated at least every 90 days/],
    ["incident response under 24 hours", /within 24 hours/],
    ["Security Rule 6.9", /Security Rule 6\.9/],
    ["OAuth revocation explained", /revocation endpoint/],
    ["Delete my data", /<DeleteMyData \/>/],
    ["30-day deletion and 90-day backups", /within 30 days[\s\S]*within 90 days/],
    ["children under 13", /under 13/],
    ["international transfers and SCCs", /Standard Contractual Clauses/],
    ["change notification", /notice will appear/],
    ["contact email", /hamza@inheritingislam\.com/],
    ["postal address on request", /postal address is available on request/],
    ["30-day reply", /reply within 30 days/],
    ["security contact", /Security&quot; in the subject/],
  ])("covers: %s", (_name, re) => {
    expect(page).toMatch(re);
  });
});
