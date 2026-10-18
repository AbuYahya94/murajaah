import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The report must not over-claim (review 2): fixed items and open limits are stated separately. */
const report = readFileSync(new URL("../docs/REPORT.md", import.meta.url), "utf8");

describe("REPORT.md claims", () => {
  it("does not claim everything is fixed", () => {
    expect(report).not.toMatch(/all are fixed/i);
  });
  it("states the open limitations", () => {
    expect(report).toMatch(/Still open, by design or until deployment/);
    expect(report).toMatch(/same-surah and whole-āyah only/);
    expect(report).toMatch(/pre-live service is untested until credentials exist/);
  });
});
