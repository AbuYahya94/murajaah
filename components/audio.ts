"use client";

import { useSyncExternalStore } from "react";

/**
 * One audio player for the whole app. Nothing downloads until someone presses
 * play; starting an āyah stops the previous one; the mini-player shows what is
 * playing and the route layout pauses it on navigation.
 */
export interface AudioState {
  key: string | null;
  status: "idle" | "loading" | "playing" | "paused" | "error";
  /** Total plays requested for this āyah (1, 3 or 5). */
  repeat: number;
  /** Plays completed so far. */
  done: number;
}

let state: AudioState = { key: null, status: "idle", repeat: 1, done: 0 };
let el: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<AudioState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

function audio(): HTMLAudioElement {
  if (el) return el;
  el = new Audio();
  el.preload = "none";
  el.addEventListener("playing", () => set({ status: "playing" }));
  el.addEventListener("pause", () => state.status === "playing" && set({ status: "paused" }));
  el.addEventListener("error", () => state.key && set({ status: "error" }));
  el.addEventListener("ended", () => {
    const done = state.done + 1;
    if (done < state.repeat) {
      set({ done });
      el!.currentTime = 0;
      void el!.play().catch(() => set({ status: "error" }));
    } else set({ done, status: "paused" });
  });
  return el;
}

async function resolveUrl(key: string): Promise<string> {
  const r = await fetch(`/api/audio?key=${encodeURIComponent(key)}`);
  if (!r.ok) throw new Error("no audio");
  return ((await r.json()) as { url: string }).url;
}

export async function play(key: string, src?: string) {
  const a = audio();
  if (state.key !== key) {
    a.pause();
    set({ key, status: "loading", done: 0 });
    try {
      a.src = src ?? (await resolveUrl(key));
    } catch {
      set({ status: "error" });
      return;
    }
    if (state.key !== key) return; // another āyah was chosen meanwhile
  } else if (state.done >= state.repeat) {
    set({ done: 0 });
  }
  set({ status: "loading" });
  a.play().catch(() => set({ status: "error" }));
}

export function pause() {
  el?.pause();
}

export function toggle(key: string, src?: string) {
  if (state.key === key && state.status === "playing") pause();
  else void play(key, src);
}

export function stop() {
  if (el) {
    el.pause();
    el.removeAttribute("src");
    el.load();
  }
  set({ key: null, status: "idle", done: 0 });
}

export function cycleRepeat() {
  const next = state.repeat === 1 ? 3 : state.repeat === 3 ? 5 : 1;
  set({ repeat: next, done: Math.min(state.done, next) });
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const server: AudioState = { key: null, status: "idle", repeat: 1, done: 0 };
export function useAudio(): AudioState {
  return useSyncExternalStore(subscribe, () => state, () => server);
}
