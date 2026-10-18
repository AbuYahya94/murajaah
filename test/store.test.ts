import { beforeEach, describe, expect, it } from "vitest";

/** A localStorage that holds data but rejects writes (quota exceeded) when told to. */
class FakeStorage {
  data = new Map<string, string>();
  rejectWrites = false;
  blockAll = false;
  getItem(k: string) {
    if (this.blockAll) throw new Error("SecurityError");
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.blockAll || this.rejectWrites) throw new Error("QuotaExceededError");
    this.data.set(k, v);
  }
  removeItem(k: string) {
    if (this.blockAll) throw new Error("SecurityError");
    this.data.delete(k);
  }
}

let storage: FakeStorage;
beforeEach(() => {
  storage = new FakeStorage();
  (globalThis as { window?: unknown }).window = { localStorage: storage, addEventListener() {}, removeEventListener() {} };
});

describe("Delete my data (review 3)", () => {
  it("clears both localStorage and the session fallback after a quota-rejected write", async () => {
    const store = await import("@/lib/review/store");
    const { add } = await import("@/lib/review/queue");
    store.updateQueue((q) => add(q, "2:48", "2026-10-18")); // persisted
    storage.rejectWrites = true;
    store.updateQueue((q) => add(q, "2:123", "2026-10-18")); // only in the session fallback
    expect(store.snapshot().queue.map((i) => i.key)).toEqual(["2:123", "2:48"]);

    const result = store.clearAll();
    expect(result).toEqual({ persistent: true });
    expect(storage.data.size).toBe(0);
    expect(store.snapshot().queue).toEqual([]); // the fallback no longer shadows anything
  });

  it("reports when the browser blocks storage, and still clears the session copy", async () => {
    const store = await import("@/lib/review/store");
    const { add } = await import("@/lib/review/queue");
    storage.blockAll = true;
    store.updateQueue((q) => add(q, "1:1", "2026-10-18"));
    expect(store.snapshot().queue).toHaveLength(1);
    expect(store.clearAll()).toEqual({ persistent: false });
    expect(store.snapshot().queue).toEqual([]);
  });
});

describe("saveNote at the cap (final review)", () => {
  it("returns 'full' for a new note and keeps the stored notes intact", async () => {
    const store = await import("@/lib/review/store");
    const { MAX_NOTES } = await import("@/lib/review/notes");
    for (let i = 0; i < MAX_NOTES; i++) expect(store.saveNote(`2:${i % 286 + 1}|${Math.floor(i / 286) + 3}:1`, `n${i}`)).toBe("saved");
    const before = storage.data.get([...storage.data.keys()].find((k) => k.includes("note"))!);
    expect(store.saveNote("1:1|1:2", "one too many")).toBe("full");
    expect(storage.data.get([...storage.data.keys()].find((k) => k.includes("note"))!)).toBe(before);
  });
});
