import { beforeEach, describe, expect, it } from "vitest";
import { MAX_NOTE_LENGTH, exportNotes, noteKey, parseNotes, setNote } from "@/lib/review/notes";

describe("pair notes", () => {
  it("are keyed by the canonical pair, whatever the order", () => {
    expect(noteKey("2:123", "2:48")).toBe("2:48|2:123");
    const n = setNote({}, noteKey("2:123", "2:48"), "Shafa'ah first in 2:48", new Date("2026-10-18T10:00:00Z"));
    expect(n["2:48|2:123"]).toEqual({ text: "Shafa'ah first in 2:48", updated: "2026-10-18T10:00:00.000Z" });
  });
  it("clearing the text deletes the note; length is capped; bad keys are ignored", () => {
    let n = setNote({}, "2:48|2:123", "x");
    n = setNote(n, "2:48|2:123", "   ");
    expect(n).toEqual({});
    expect(setNote({}, "2:48|2:123", "a".repeat(MAX_NOTE_LENGTH + 50))["2:48|2:123"]!.text).toHaveLength(MAX_NOTE_LENGTH);
    expect(setNote({}, "nope", "x")).toEqual({});
  });
  it("parses defensively and exports as plain text", () => {
    expect(parseNotes("not json")).toEqual({});
    expect(parseNotes(JSON.stringify({ "2:48|2:123": { text: "a", updated: "2026-10-18T00:00:00Z" }, bad: { text: "b", updated: "x" } }))).toEqual({
      "2:48|2:123": { text: "a", updated: "2026-10-18T00:00:00Z" },
    });
    expect(exportNotes({ "2:48|2:123": { text: "cue", updated: "2026-10-18T00:00:00Z" } })).toBe("2:48 and 2:123 (edited 2026-10-18)\ncue\n");
  });
});

class FakeStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe("notes storage", () => {
  let storage: FakeStorage;
  beforeEach(() => {
    storage = new FakeStorage();
    (globalThis as { window?: unknown }).window = { localStorage: storage, addEventListener() {}, removeEventListener() {} };
  });
  it("saves in this browser and Delete my data removes notes too", async () => {
    const store = await import("@/lib/review/store");
    store.saveNote("2:48|2:123", "cue");
    expect(store.snapshot().notes["2:48|2:123"]!.text).toBe("cue");
    expect(storage.data.has("murajaah:notes:v1")).toBe(true);
    store.clearAll();
    expect(storage.data.has("murajaah:notes:v1")).toBe(false);
    expect(store.snapshot().notes).toEqual({});
  });
});

describe("notes after deletion and when storage is blocked (review 6)", () => {
  let storage: FakeStorage & { rejectWrites?: boolean };
  beforeEach(() => {
    storage = new FakeStorage();
    (globalThis as { window?: unknown }).window = { localStorage: storage, addEventListener() {}, removeEventListener() {} };
  });

  it("a save that was pending when Delete my data ran is discarded, so deleted text cannot come back", async () => {
    const store = await import("@/lib/review/store");
    const gen = store.getDataGeneration();
    store.saveNote("2:48|2:123", "first", gen);
    store.clearAll(); // this tab
    expect(store.saveNote("2:48|2:123", "first, edited", gen)).toBe("discarded");
    expect(storage.data.has("murajaah:notes:v1")).toBe(false);
    expect(store.saveNote("2:48|2:123", "new", store.getDataGeneration())).toBe("saved");
  });

  it("a deletion in another tab also invalidates pending edits here", async () => {
    const store = await import("@/lib/review/store");
    const gen = store.getDataGeneration();
    store.handleForeignDeletion("murajaah:notes:v1");
    expect(store.getDataGeneration()).toBe(gen + 1);
    expect(store.saveNote("2:48|2:123", "old draft", gen)).toBe("discarded");
  });

  it("reports 'unsaved' when the browser refuses storage", async () => {
    const store = await import("@/lib/review/store");
    storage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(store.saveNote("2:48|2:123", "cue", store.getDataGeneration())).toBe("unsaved");
  });
});

describe("note cap never drops existing notes (final review)", () => {
  it("refuses a new note beyond MAX_NOTES and keeps every existing note", async () => {
    const { setNote, wouldExceedCap, MAX_NOTES } = await import("@/lib/review/notes");
    let notes = {};
    for (let i = 0; i < MAX_NOTES; i++) notes = setNote(notes, `2:${i % 286 + 1}|${Math.floor(i / 286) + 3}:1`, `note ${i}`);
    expect(Object.keys(notes)).toHaveLength(MAX_NOTES);
    const first = Object.keys(notes)[0]!;
    expect(wouldExceedCap(notes, "1:1|1:2", "new")).toBe(true);
    const after = setNote(notes, "1:1|1:2", "new");
    expect(after).toBe(notes);
    expect(after[first as keyof typeof after]).toBeDefined();
    // Editing or clearing an existing note still works at the cap.
    expect(wouldExceedCap(notes, first, "edited")).toBe(false);
    expect(Object.keys(setNote(notes, first, "")).length).toBe(MAX_NOTES - 1);
  });
});
