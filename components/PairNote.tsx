"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_NOTE_LENGTH, exportNotes, noteKey } from "@/lib/review/notes";
import { getDataGeneration, saveNote, useDataGeneration, useNotes, useNotesPersisted, type SaveResult } from "@/lib/review/store";
import { useHydrated } from "./hooks";

const PROMPTS = ["What helps you remember which comes first?", "Which word marks the point where the two āyāt part ways?", "Where in your revision have you mixed these up before?"];

/**
 * A private note on a confusion pair, saved in this browser as you type.
 * Drafts and pending saves belong to a data generation: when "Delete my data"
 * runs (here or in another tab) the generation changes, the visible draft is
 * dropped and any pending save is discarded, so deleted text never returns.
 */
export function PairNote({ a, b }: { a: string; b: string }) {
  const hydrated = useHydrated();
  const notes = useNotes();
  const generation = useDataGeneration();
  // Read from the store, not component state, so a remount still knows the note is memory-only.
  const persisted = useNotesPersisted();
  const key = noteKey(a, b);
  const saved = notes[key]?.text ?? "";
  const [draft, setDraft] = useState<{ gen: number; text: string } | null>(null);
  const [result, setResult] = useState<{ gen: number; status: "saving" | SaveResult } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  // The edit waiting for the debounce, so leaving the page can save it at once.
  const pending = useRef<{ gen: number; text: string } | null>(null);

  // A draft or status from before a deletion no longer applies.
  const value = draft && draft.gen === generation ? draft.text : saved;
  const local = result && result.gen === generation ? result.status : null;
  const status = local === "saving" ? "saving" : (saved || local) && !persisted ? "unsaved" : local;

  // Leaving the page (navigation, tab close) saves a pending edit immediately instead of dropping it.
  useEffect(() => {
    const flush = () => {
      window.clearTimeout(timer.current);
      const p = pending.current;
      pending.current = null;
      if (p) saveNote(key, p.text, p.gen); // a stale generation is discarded inside saveNote
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [key]);
  useEffect(() => {
    window.clearTimeout(timer.current); // a deletion cancels the pending save
    pending.current = null;
  }, [generation]);

  if (!hydrated) return <div className="skeleton" style={{ minHeight: "8rem" }} aria-hidden="true" />;

  const onChange = (text: string) => {
    const gen = getDataGeneration();
    setDraft({ gen, text });
    setResult({ gen, status: "saving" });
    window.clearTimeout(timer.current);
    pending.current = { gen, text };
    timer.current = window.setTimeout(() => {
      pending.current = null;
      const r = saveNote(key, text, gen);
      if (r !== "discarded") setResult({ gen, status: r });
    }, 400);
  };

  const download = () => {
    const blob = new Blob([exportNotes(value && !notes[key] ? { ...notes, [key]: { text: value, updated: new Date().toISOString() } } : notes)], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "murajaah-notes.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  const message =
    status === "saving"
      ? "Saving…"
      : status === "full"
        ? "Not saved: you have 500 notes, the most this browser keeps. Download your notes and clear some to add a new one."
        : status === "unsaved"
        ? "Not saved: your browser blocked storage. Copy or download your note before closing this tab."
        : status === "saved" || saved
          ? "Saved in this browser only"
          : "Kept in this browser only; never sent to a server";

  return (
    <div className="pair-note">
      <label htmlFor="pair-note" className="pair-note-label">
        Your note on {a} and {b}
      </label>
      <ul className="prompts" aria-label="Questions to consider">
        {PROMPTS.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <textarea
        id="pair-note"
        className="pair-note-input"
        rows={4}
        maxLength={MAX_NOTE_LENGTH}
        value={value}
        placeholder="For example, the cue you use to tell them apart."
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="pair-note-bar">
        <span className={status === "unsaved" || status === "full" ? "note-warn" : "muted"} role={status === "unsaved" || status === "full" ? "alert" : "status"} aria-live="polite">
          {message}
        </span>
        <button type="button" className="btn btn-sm" onClick={download} disabled={!value && Object.keys(notes).length === 0}>
          Download my notes
        </button>
      </div>
    </div>
  );
}
