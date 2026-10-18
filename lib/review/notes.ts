/**
 * Private notes on confusion pairs ("how I tell 2:48 and 2:123 apart").
 * Pure functions; persistence is in ./store.ts (this browser only).
 */
import { pairKey } from "./queue.ts";

export const MAX_NOTE_LENGTH = 2000;
export const MAX_NOTES = 500;

export interface Note {
  text: string;
  /** ISO timestamp of the last edit. */
  updated: string;
}
export type Notes = Record<string, Note>;

const PAIR_RE = /^\d{1,3}:\d{1,3}\|\d{1,3}:\d{1,3}$/;

/** Notes are keyed by the canonical pair key, so either order finds the same note. */
export function noteKey(a: string, b: string): string {
  return pairKey(a, b);
}

/**
 * True when saving `text` under `key` would add a NEW note beyond MAX_NOTES.
 * Existing notes are never dropped to make room: the caller must refuse the
 * new note and tell the person, so nothing they wrote disappears silently.
 */
export function wouldExceedCap(notes: Notes, key: string, text: string): boolean {
  return !(key in notes) && text.trim() !== "" && Object.keys(notes).length >= MAX_NOTES;
}

export function setNote(notes: Notes, key: string, text: string, now = new Date()): Notes {
  if (!PAIR_RE.test(key) || wouldExceedCap(notes, key, text)) return notes;
  const next = { ...notes };
  const clean = text.slice(0, MAX_NOTE_LENGTH);
  if (clean.trim() === "") delete next[key];
  else next[key] = { text: clean, updated: now.toISOString() };
  return next;
}

export function parseNotes(raw: string | null): Notes {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out: Notes = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (!PAIR_RE.test(k) || !v || typeof v !== "object") continue;
    const { text, updated } = v as Record<string, unknown>;
    if (typeof text !== "string" || typeof updated !== "string" || text.trim() === "") continue;
    out[k] = { text: text.slice(0, MAX_NOTE_LENGTH), updated };
  }
  return out;
}

/** Plain-text export of all notes, for the person's own records. */
export function exportNotes(notes: Notes): string {
  const keys = Object.keys(notes).sort();
  if (keys.length === 0) return "No notes.\n";
  return keys.map((k) => `${k.replace("|", " and ")} (edited ${notes[k]!.updated.slice(0, 10)})\n${notes[k]!.text}\n`).join("\n");
}
