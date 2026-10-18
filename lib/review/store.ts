"use client";

import { useSyncExternalStore } from "react";
import { parseNotes, setNote as setNoteIn, type Notes } from "./notes";
import { parse, type ReviewItem } from "./queue";

/**
 * Local-only persistence. Nothing here is ever sent to a server: the queue and
 * preferences live in this browser's localStorage. Every access is wrapped,
 * because storage can be missing, full, or blocked (private mode, policies).
 */

const QUEUE_KEY = "murajaah:review:v1";
const PREFS_KEY = "murajaah:prefs:v1";
const NOTES_KEY = "murajaah:notes:v1";

export type Density = "comfortable" | "compact";
export interface Prefs {
  translation: boolean;
  density: Density;
  /** Review: hide the text until the user reveals it. */
  conceal: boolean;
}
const DEFAULT_PREFS: Prefs = { translation: true, density: "comfortable", conceal: true };

/** Session fallback when localStorage refuses a write, so the page keeps working. */
const memory = new Map<string, string>();

function read(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    memory.delete(key);
    return true;
  } catch {
    memory.set(key, value);
    return false;
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();
let queueCache: { raw: string | null; value: ReviewItem[] } = { raw: null, value: [] };
let prefsCache: { raw: string | null; value: Prefs } = { raw: null, value: DEFAULT_PREFS };
let notesCache: { raw: string | null; value: Notes } = { raw: null, value: {} };

function getNotes(): Notes {
  const raw = read(NOTES_KEY);
  if (raw !== notesCache.raw) notesCache = { raw, value: parseNotes(raw) };
  return notesCache.value;
}
const NO_NOTES: Notes = {};

/** Private pair notes (this browser only). */
export function useNotes(): Notes {
  return useSyncExternalStore(subscribe, getNotes, () => NO_NOTES);
}

export function saveNote(key: string, text: string) {
  lastWriteFailed = !write(NOTES_KEY, JSON.stringify(setNoteIn(getNotes(), key, text)));
  emit();
}
/** Set when the last write failed, so the UI can say the change was not saved. */
let lastWriteFailed = false;

function subscribe(fn: Listener) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === QUEUE_KEY || e.key === PREFS_KEY || e.key === NOTES_KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}
const emit = () => listeners.forEach((l) => l());

function getQueue(): ReviewItem[] {
  const raw = read(QUEUE_KEY);
  if (raw !== queueCache.raw) queueCache = { raw, value: parse(raw) };
  return queueCache.value;
}

function getPrefs(): Prefs {
  const raw = read(PREFS_KEY);
  if (raw !== prefsCache.raw) {
    let value = DEFAULT_PREFS;
    try {
      const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
      value = {
        translation: typeof p.translation === "boolean" ? p.translation : DEFAULT_PREFS.translation,
        density: p.density === "compact" ? "compact" : "comfortable",
        conceal: typeof p.conceal === "boolean" ? p.conceal : DEFAULT_PREFS.conceal,
      };
    } catch {
      /* keep defaults */
    }
    prefsCache = { raw, value };
  }
  return prefsCache.value;
}

const EMPTY: ReviewItem[] = [];
const serverQueue = () => EMPTY;
const serverPrefs = () => DEFAULT_PREFS;

export function useQueue(): ReviewItem[] {
  return useSyncExternalStore(subscribe, getQueue, serverQueue);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, serverPrefs);
}

export function useStorageHealthy(): boolean {
  return useSyncExternalStore(subscribe, () => !lastWriteFailed, () => true);
}

export function updateQueue(fn: (q: ReviewItem[]) => ReviewItem[]) {
  lastWriteFailed = !write(QUEUE_KEY, JSON.stringify(fn(getQueue())));
  emit();
}

export function updatePrefs(patch: Partial<Prefs>) {
  lastWriteFailed = !write(PREFS_KEY, JSON.stringify({ ...getPrefs(), ...patch }));
  emit();
}

export interface ClearResult {
  /** localStorage entries removed (false if the browser blocked access). */
  persistent: boolean;
}

/**
 * "Delete my data": removes the review list, notes and preferences from BOTH places
 * they can live (localStorage and this session's fallback map), resets the
 * cached snapshots and notifies every view. Reports whether the persistent
 * removal succeeded so the UI can say exactly what happened.
 */
export function clearAll(): ClearResult {
  memory.delete(QUEUE_KEY);
  memory.delete(PREFS_KEY);
  memory.delete(NOTES_KEY);
  let persistent = true;
  try {
    window.localStorage.removeItem(QUEUE_KEY);
    window.localStorage.removeItem(PREFS_KEY);
    window.localStorage.removeItem(NOTES_KEY);
  } catch {
    persistent = false;
  }
  queueCache = { raw: null, value: [] };
  prefsCache = { raw: null, value: DEFAULT_PREFS };
  notesCache = { raw: null, value: {} };
  lastWriteFailed = false;
  emit();
  return { persistent };
}

/** Current snapshots, for tests and non-React callers. */
export const snapshot = () => ({ queue: getQueue(), prefs: getPrefs(), notes: getNotes() });
