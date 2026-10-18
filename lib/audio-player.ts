/**
 * Framework-free audio controller (one per app), so its ordering rules are
 * unit-tested. Rules:
 *
 * - Every play request gets an id; a newer request cancels the older one's
 *   URL lookup (AbortController) and makes any late result a no-op.
 * - The element's source is assigned only after that staleness check, and
 *   `loadedKey` always names the āyah whose audio is in the element.
 * - A failed lookup clears the source and shows an error; old audio is never
 *   left playing under a new label.
 * - Resuming is allowed only when the element holds this āyah's audio.
 * - `cancel()` (used on navigation) aborts pending work and pauses.
 * - Every async outcome (lookup, play(), resume, repeat) is checked against
 *   the generation that started it, so a late failure of an older attempt
 *   can never mark the current āyah as errored.
 */

export interface AudioLike {
  src: string;
  paused: boolean;
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
  removeAttribute(name: string): void;
  load(): void;
  addEventListener(type: string, fn: () => void): void;
}

export interface PlayerState {
  /** The āyah the player is showing (playing, loading, paused or failed). */
  key: string | null;
  status: "idle" | "loading" | "playing" | "paused" | "error";
  repeat: number;
  done: number;
}

export interface PlayerDeps {
  createAudio: () => AudioLike;
  /** Resolve an āyah's audio URL; must honor the abort signal. */
  lookup: (key: string, signal: AbortSignal) => Promise<string>;
}

export function createPlayer({ createAudio, lookup }: PlayerDeps) {
  let state: PlayerState = { key: null, status: "idle", repeat: 1, done: 0 };
  let el: AudioLike | null = null;
  /** Āyah whose audio is currently assigned to the element. */
  let loadedKey: string | null = null;
  let seq = 0;
  let pending: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<PlayerState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };

  const clearSource = () => {
    if (!el) return;
    el.pause();
    el.removeAttribute("src");
    el.load();
    loadedKey = null;
  };

  function audio(): AudioLike {
    if (el) return el;
    const a = createAudio();
    el = a;
    a.addEventListener("playing", () => {
      if (loadedKey === state.key) set({ status: "playing" });
    });
    a.addEventListener("pause", () => {
      if (state.status === "playing") set({ status: "paused" });
    });
    a.addEventListener("error", () => {
      if (loadedKey === state.key && state.key) {
        clearSource();
        set({ status: "error" });
      }
    });
    a.addEventListener("ended", () => {
      if (loadedKey !== state.key) return;
      const done = state.done + 1;
      if (done < state.repeat) {
        set({ done });
        a.currentTime = 0;
        const gen = seq;
        a.play().catch(() => {
          if (gen === seq) set({ status: "error" }); // ignore if superseded meanwhile
        });
      } else set({ done, status: "paused" });
    });
    return a;
  }

  async function play(key: string, src?: string) {
    const a = audio();
    // Resume only if the element already holds this āyah's audio.
    // Every attempt, including a resume, is a new generation: any late outcome
    // of an older attempt (a rejected play(), a lookup) is ignored.
    const id = ++seq;
    if (loadedKey === key && state.key === key && state.status !== "error") {
      if (state.done >= state.repeat) set({ done: 0 });
      set({ status: "loading" });
      a.play().catch(() => {
        if (id === seq) set({ status: "error" });
      });
      return;
    }
    pending?.abort();
    const ctrl = new AbortController();
    pending = ctrl;
    clearSource();
    set({ key, status: "loading", done: 0 });
    let url: string;
    try {
      url = src ?? (await lookup(key, ctrl.signal));
    } catch {
      if (id !== seq) return; // superseded: the newer request owns the state
      pending = null;
      clearSource();
      set({ status: "error" });
      return;
    }
    if (id !== seq || ctrl.signal.aborted) return; // stale result: never assign it
    pending = null;
    a.src = url;
    loadedKey = key;
    a.play().catch(() => {
      if (id === seq) set({ status: "error" });
    });
  }

  return {
    getState: () => state,
    /** For tests and diagnostics. */
    getLoadedKey: () => loadedKey,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    play,
    toggle(key: string, src?: string) {
      if (state.key === key && (state.status === "playing" || state.status === "loading")) {
        if (state.status === "loading") this.cancel();
        else el?.pause();
      } else void play(key, src);
    },
    pause() {
      el?.pause();
    },
    /** Abort pending lookups and pause (navigation). */
    cancel() {
      seq++;
      pending?.abort();
      pending = null;
      el?.pause();
      if (state.status === "loading") set({ status: loadedKey === state.key ? "paused" : "idle" });
    },
    stop() {
      seq++;
      pending?.abort();
      pending = null;
      clearSource();
      set({ key: null, status: "idle", done: 0 });
    },
    cycleRepeat() {
      const next = state.repeat === 1 ? 3 : state.repeat === 3 ? 5 : 1;
      set({ repeat: next, done: Math.min(state.done, next) });
    },
  };
}

export type Player = ReturnType<typeof createPlayer>;
