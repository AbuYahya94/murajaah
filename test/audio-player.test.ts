import { describe, expect, it } from "vitest";
import { createPlayer, type AudioLike } from "@/lib/audio-player";

class FakeAudio implements AudioLike {
  /** When set, play() returns a promise the test settles by hand. */
  manual = false;
  pendingPlays: Array<{ src: string; resolve: () => void; reject: (e: Error) => void }> = [];
  src = "";
  paused = true;
  currentTime = 0;
  plays: string[] = [];
  private handlers = new Map<string, Array<() => void>>();
  addEventListener(t: string, fn: () => void) {
    this.handlers.set(t, [...(this.handlers.get(t) ?? []), fn]);
  }
  emit(t: string) {
    (this.handlers.get(t) ?? []).forEach((f) => f());
  }
  play(): Promise<void> {
    if (!this.src) return Promise.reject(new Error("no source"));
    const src = this.src;
    this.plays.push(src);
    if (this.manual) {
      return new Promise<void>((resolve, reject) => this.pendingPlays.push({ src, resolve, reject }));
    }
    this.paused = false;
    this.emit("playing");
    return Promise.resolve();
  }
  pause() {
    if (!this.paused) {
      this.paused = true;
      this.emit("pause");
    }
  }
  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
  load() {}
}

/** A lookup whose answers the test resolves or rejects by hand. */
function controllable() {
  const calls: Array<{ key: string; signal: AbortSignal; resolve: (u: string) => void; reject: (e: Error) => void }> = [];
  const lookup = (key: string, signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      calls.push({ key, signal, resolve, reject });
    });
  return { calls, lookup };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const fake = new FakeAudio();
  const c = controllable();
  const player = createPlayer({ createAudio: () => fake, lookup: c.lookup });
  return { fake, player, calls: c.calls };
}

describe("audio player", () => {
  it("never plays the previous āyah under a new label after a failed lookup (2:48 -> fail 2:123 -> retry 2:123)", async () => {
    const { fake, player, calls } = setup();
    const p1 = player.play("2:48");
    calls[0]!.resolve("u/2-48.mp3");
    await p1;
    expect(fake.src).toBe("u/2-48.mp3");

    const p2 = player.play("2:123");
    calls[1]!.reject(new Error("lookup failed"));
    await p2;
    expect(player.getState()).toMatchObject({ key: "2:123", status: "error" });
    expect(fake.src).toBe("");
    expect(player.getLoadedKey()).toBeNull();

    const p3 = player.play("2:123");
    expect(fake.src).toBe(""); // nothing plays while the lookup is pending
    calls[2]!.resolve("u/2-123.mp3");
    await p3;
    expect(fake.src).toBe("u/2-123.mp3");
    expect(fake.plays).toEqual(["u/2-48.mp3", "u/2-123.mp3"]);
    expect(player.getState()).toMatchObject({ key: "2:123", status: "playing" });
  });

  it("ignores an out-of-order lookup result and aborts the superseded request", async () => {
    const { fake, player, calls } = setup();
    const slow = player.play("2:1");
    const fast = player.play("2:2");
    expect(calls[0]!.signal.aborted).toBe(true);
    calls[1]!.resolve("u/2-2.mp3");
    await fast;
    calls[0]!.resolve("u/2-1.mp3"); // arrives late
    await slow;
    expect(fake.src).toBe("u/2-2.mp3");
    expect(player.getState().key).toBe("2:2");
    expect(fake.plays).toEqual(["u/2-2.mp3"]);
  });

  it("cancel() on navigation aborts a pending lookup so nothing starts afterwards", async () => {
    const { fake, player, calls } = setup();
    const p = player.play("1:1");
    player.cancel();
    expect(calls[0]!.signal.aborted).toBe(true);
    calls[0]!.resolve("u/1-1.mp3");
    await p;
    await flush();
    expect(fake.plays).toEqual([]);
    expect(player.getState().status).not.toBe("playing");
  });

  it("resumes only the āyah whose audio is loaded", async () => {
    const { fake, player, calls } = setup();
    const p = player.play("1:2");
    calls[0]!.resolve("u/1-2.mp3");
    await p;
    player.pause();
    await player.play("1:2"); // resume: no new lookup
    expect(calls).toHaveLength(1);
    expect(fake.plays).toEqual(["u/1-2.mp3", "u/1-2.mp3"]);
  });

  it("uses a known URL without a lookup", async () => {
    const { fake, player, calls } = setup();
    await player.play("1:3", "u/1-3.mp3");
    expect(calls).toHaveLength(0);
    expect(fake.src).toBe("u/1-3.mp3");
  });
});

describe("audio player: late outcomes of superseded playback (review 3)", () => {
  it("an obsolete resume that rejects later does not mark the newly selected āyah as errored", async () => {
    const { fake, player, calls } = setup();
    const first = player.play("2:48");
    calls[0]!.resolve("u/2-48.mp3");
    await first;
    player.pause();
    fake.manual = true;
    void player.play("2:48"); // resume; its play() promise is still pending
    const resume = fake.pendingPlays[0]!;
    fake.manual = false;
    const next = player.play("2:123", "u/2-123.mp3"); // user selects another āyah
    await next;
    expect(player.getState()).toMatchObject({ key: "2:123", status: "playing" });
    resume.reject(new Error("AbortError: play() interrupted")); // the old resume fails late
    await flush();
    expect(player.getState()).toMatchObject({ key: "2:123", status: "playing" });
  });

  it("an obsolete repeat that rejects later does not mark the next āyah as errored", async () => {
    const { fake, player } = setup();
    player.cycleRepeat(); // 3x
    await player.play("1:1", "u/1-1.mp3");
    fake.manual = true;
    fake.emit("ended"); // repeat starts; its play() is pending
    const repeat = fake.pendingPlays[0]!;
    fake.manual = false;
    await player.play("1:2", "u/1-2.mp3");
    repeat.reject(new Error("interrupted"));
    await flush();
    expect(player.getState()).toMatchObject({ key: "1:2", status: "playing" });
  });

  it("an obsolete first play() that rejects after a new selection is ignored", async () => {
    const { fake, player } = setup();
    fake.manual = true;
    await player.play("1:3", "u/1-3.mp3");
    const old = fake.pendingPlays[0]!;
    fake.manual = false;
    await player.play("1:4", "u/1-4.mp3");
    old.reject(new Error("interrupted"));
    await flush();
    expect(player.getState()).toMatchObject({ key: "1:4", status: "playing" });
  });
});
