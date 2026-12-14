"use client";

import { useId, useState } from "react";
import type { GlossaryEntry } from "./topic-learning-types";
import styles from "./topic-learning.module.css";

const maxOccurrencesPerTerm = 5;

function GlossaryTerm({ text, entry }: { text: string; entry: GlossaryEntry }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span
      className={styles.term}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (
          event.pointerType === "mouse" &&
          !event.currentTarget.contains(document.activeElement)
        )
          setOpen(false);
      }}
    >
      <button
        type="button"
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          if (event.detail === 0) setOpen(true);
          else if (!window.matchMedia("(hover: hover)").matches) setOpen(!open);
          else setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        {text}
      </button>
      {open && (
        <span id={id} role="tooltip" className={styles.definition}>
          <strong>{entry.term}</strong>
          <span>{entry.definition}</span>
          {entry.reference && <small>{entry.reference}</small>}
        </span>
      )}
    </span>
  );
}

export function GlossaryText({
  text,
  glossary,
}: {
  text: string;
  glossary: GlossaryEntry[];
}) {
  const entries = new Map(
    glossary.map((entry) => [entry.term.toLowerCase(), entry]),
  );
  const pattern = [...entries.keys()]
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const matches =
    pattern &&
    new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, "giu");
  if (!matches) return <div className={styles.prose}>{text}</div>;
  const content = [];
  const occurrences = new Map<string, number>();
  let termsAtLimit = 0;
  let end = 0;
  for (const match of text.matchAll(matches)) {
    const position = match.index;
    const key = match[0].toLowerCase();
    const entry = entries.get(key);
    const count = occurrences.get(key) ?? 0;
    if (!entry || count >= maxOccurrencesPerTerm) continue;
    occurrences.set(key, count + 1);
    content.push(
      text.slice(end, position),
      <GlossaryTerm key={position} text={match[0]} entry={entry} />,
    );
    end = position + match[0].length;
    if (count + 1 === maxOccurrencesPerTerm) {
      termsAtLimit++;
      if (termsAtLimit === entries.size) break;
    }
  }
  return (
    <div className={styles.prose}>
      {content}
      {text.slice(end)}
    </div>
  );
}
