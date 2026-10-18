import { beforeEach, describe, expect, it, vi } from "vitest";

/** Review 7: deletion must always signal other tabs, and memory-only notes must say so. */
class FakeStorage {
  data = new Map<string, string>();
  reject = false;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.reject && k !== "murajaah:deleted:v1") throw new Error("QuotaExceededError");
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

const posted: unknown[] = [];
let channelHandler: ((e: { data: unknown }) => void) | null = null;
class FakeChannel {
  constructor(public name: string) {}
  postMessage(m: unknown) {
    posted.push(m);
  }
  set onmessage(fn: (e: { data: unknown }) => void) {
    channelHandler = fn;
  }
  close() {}
}

let storage: FakeStorage;
let storageHandler: ((e: Partial<StorageEvent>) => void) | null = null;

beforeEach(() => {
  vi.resetModules();
  storage = new FakeStorage();
  posted.length = 0;
  channelHandler = null;
  storageHandler = null;
  (globalThis as Record<string, unknown>).BroadcastChannel = FakeChannel;
  (globalThis as { window?: unknown }).window = {
    localStorage: storage,
    addEventListener: (type: string, fn: (e: Partial<StorageEvent>) => void) => {
      if (type === "storage") storageHandler = fn;
    },
    removeEventListener() {},
  };
});

describe("deletion always reaches other tabs", () => {
  it("Delete my data writes a tombstone and broadcasts, even when nothing was stored", async () => {
    const store = await import("@/lib/review/store");
    store.clearAll();
    expect(storage.data.has("murajaah:deleted:v1")).toBe(true);
    expect(posted).toEqual([expect.objectContaining({ type: "deleted" })]);
  });

  it("a tombstone from another tab wipes a memory-only note here", async () => {
    const store = await import("@/lib/review/store");
    storage.reject = true;
    store.listenAcrossTabs();
    expect(store.saveNote("2:48|2:123", "secret", store.getDataGeneration())).toBe("unsaved");
    expect(store.snapshot().notes["2:48|2:123"]).toBeDefined();
    storageHandler!({ key: "murajaah:deleted:v1", newValue: "123-abc" });
    expect(store.snapshot().notes).toEqual({});
  });

  it("a BroadcastChannel message from another tab does the same", async () => {
    const store = await import("@/lib/review/store");
    storage.reject = true;
    store.listenAcrossTabs();
    store.saveNote("2:48|2:123", "secret", store.getDataGeneration());
    const gen = store.getDataGeneration();
    channelHandler!({ data: { type: "deleted", id: "other-tab" } });
    expect(store.snapshot().notes).toEqual({});
    expect(store.getDataGeneration()).toBe(gen + 1);
  });
});

describe("memory-only notes are reported as not saved after remounting", () => {
  it("notesArePersisted is false while notes live only in memory, true once stored", async () => {
    const store = await import("@/lib/review/store");
    storage.reject = true;
    store.saveNote("2:48|2:123", "cue", store.getDataGeneration());
    expect(store.notesArePersisted()).toBe(false);
    storage.reject = false;
    store.saveNote("2:48|2:123", "cue 2", store.getDataGeneration());
    expect(store.notesArePersisted()).toBe(true);
  });
});
