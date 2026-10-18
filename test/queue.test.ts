import { describe, expect, it } from "vitest";
import { MAX_ITEMS, add, has, isPair, markRevised, ordered, pairKey, parse, remove, today, versesOf } from "@/lib/review/queue";

describe("review list", () => {
  it("adds to the top, de-duplicates and re-surfaces", () => {
    let q = add([], "2:48", "2026-10-01");
    q = add(q, "2:123", "2026-10-02");
    q = markRevised(q, "2:48", "2026-10-03");
    q = add(q, "2:48", "2026-10-04");
    expect(q.map((i) => i.key)).toEqual(["2:48", "2:123"]);
    expect(q[0]).toEqual({ key: "2:48", added: "2026-10-04" });
  });
  it("stores confusion pairs under one canonical key", () => {
    expect(pairKey("2:123", "2:48")).toBe("2:48|2:123");
    expect(pairKey("2:48", "2:123")).toBe("2:48|2:123");
    const q = add([], pairKey("2:123", "2:48"), "2026-10-01");
    expect(has(q, "2:48|2:123")).toBe(true);
    expect(isPair(q[0]!.key)).toBe(true);
    expect(versesOf(q[0]!.key)).toEqual(["2:48", "2:123"]);
  });
  it("rejects malformed keys and non-canonical pairs", () => {
    expect(add([], "2:", "2026-10-01")).toEqual([]);
    expect(add([], "2:123|2:48", "2026-10-01")).toEqual([]);
    expect(add([], "2:48|2:48", "2026-10-01")).toEqual([]);
  });
  it("removes and checks membership", () => {
    const q = add(add([], "1:1", "2026-10-01"), "1:2", "2026-10-01");
    expect(has(q, "1:1")).toBe(true);
    expect(has(remove(q, "1:1"), "1:1")).toBe(false);
  });
  it("orders: unrevised newest first, then oldest revision first", () => {
    const q = [
      { key: "1:1", added: "2026-10-01", revised: "2026-10-05" },
      { key: "1:2", added: "2026-10-02" },
      { key: "1:3", added: "2026-10-03" },
      { key: "1:4", added: "2026-10-01", revised: "2026-10-04" },
    ];
    expect(ordered(q).map((i) => i.key)).toEqual(["1:3", "1:2", "1:4", "1:1"]);
  });
  it("caps the list size", () => {
    let q = add([], "1:1", "2026-10-01");
    for (let i = 1; i <= MAX_ITEMS + 5; i++) q = add(q, `2:${(i % 286) + 1}`, "2026-10-01");
    expect(q.length).toBeLessThanOrEqual(MAX_ITEMS);
  });
  it("parses defensively", () => {
    expect(parse(null)).toEqual([]);
    expect(parse("not json")).toEqual([]);
    expect(parse('{"a":1}')).toEqual([]);
    const raw = JSON.stringify([
      { key: "2:48", added: "2026-10-01", revised: "2026-10-02" },
      { key: "2:48", added: "2026-10-01" },
      { key: "2:48|2:123", added: "2026-10-01" },
      { key: "2:123|2:48", added: "2026-10-01" },
      { key: "x", added: "2026-10-01" },
      { key: "1:1", added: "yesterday" },
      null,
      { key: "1:2", added: "2026-10-01", revised: 5 },
    ]);
    expect(parse(raw)).toEqual([
      { key: "2:48", added: "2026-10-01", revised: "2026-10-02" },
      { key: "2:48|2:123", added: "2026-10-01" },
      { key: "1:2", added: "2026-10-01" },
    ]);
  });
  it("formats local dates", () => {
    expect(today(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
