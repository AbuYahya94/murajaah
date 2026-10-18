"use client";

import { useSyncExternalStore } from "react";
import { createPlayer, type Player, type PlayerState } from "@/lib/audio-player";

/**
 * The app's single audio player (rules in lib/audio-player.ts). Nothing
 * downloads until someone presses play; the URL is looked up only when the
 * screen did not already have it.
 */
let player: Player | null = null;
function get(): Player {
  player ??= createPlayer({
    createAudio: () => {
      const a = new Audio();
      a.preload = "none";
      return a;
    },
    lookup: async (key, signal) => {
      const r = await fetch(`/api/audio?key=${encodeURIComponent(key)}`, { signal });
      if (!r.ok) throw new Error("no audio");
      return ((await r.json()) as { url: string }).url;
    },
  });
  return player;
}

export const toggle = (key: string, src?: string) => get().toggle(key, src);
export const pause = () => get().pause();
export const cancel = () => get().cancel();
export const stop = () => get().stop();
export const cycleRepeat = () => get().cycleRepeat();

const server: PlayerState = { key: null, status: "idle", repeat: 1, done: 0 };
export function useAudio(): PlayerState {
  return useSyncExternalStore(
    (fn) => {
      const unsub = get().subscribe(fn);
      return () => {
        unsub();
      };
    },
    () => get().getState(),
    () => server,
  );
}
