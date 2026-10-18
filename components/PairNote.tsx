"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_NOTE_LENGTH, exportNotes, noteKey } from "@/lib/review/notes";
import { saveNote, useNotes } from "@/lib/review/store";
import { useHydrated } from "./hooks";

const PROMPTS = ["What helps you remember which comes first?", "Which word marks the point where the two āyāt part ways?", "Where in your revision have you mixed these up before?"];

/** A private note on a confusion pair, saved in this browser as you type. */
export function PairNote({ a, b }: { a: string; b: string }) {
  const hydrated = useHydrated();
  const notes = useNotes();
  const key = noteKey(a, b);
  const saved = notes[key]?.text ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<number | undefined>(undefined);
  const value = draft ?? saved;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!hydrated) return <div className="skeleton" style={{ minHeight: "8rem" }} aria-hidden="true" />;

  const onChange = (text: string) => {
    setDraft(text);
    setStatus("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      saveNote(key, text);
      setStatus("saved");
    }, 400);
  };

  const download = () => {
    const blob = new Blob([exportNotes(notes)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "murajaah-notes.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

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
        <span className="muted" role="status" aria-live="polite">
          {status === "saving" ? "Saving…" : status === "saved" || saved ? "Saved in this browser only" : "Kept in this browser only; never sent to a server"}
        </span>
        <button type="button" className="btn btn-quiet btn-sm" onClick={download} disabled={Object.keys(notes).length === 0}>
          Download my notes
        </button>
      </div>
    </div>
  );
}
