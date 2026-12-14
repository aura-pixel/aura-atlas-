"use client";

import { useRef, useState } from "react";
import type { GlossaryEntry, ReadingBlock } from "./topic-learning-types";
import styles from "./topic-learning.module.css";

export function ReadingBlockEditor({
  block,
  onChange,
}: {
  block: ReadingBlock;
  onChange: (value: ReadingBlock) => void;
}) {
  const reading = useRef<HTMLTextAreaElement>(null);
  const [entry, setEntry] = useState<GlossaryEntry | null>(null);
  const [editing, setEditing] = useState<number>();
  const [error, setError] = useState("");
  function start(value: GlossaryEntry, index?: number) {
    setError("");
    setEditing(index);
    setEntry(value);
  }
  function fromSelection() {
    const input = reading.current;
    if (!input) return;
    const term = input.value
      .slice(input.selectionStart, input.selectionEnd)
      .trim();
    if (!term || term.length > 160 || /[\r\n]/.test(term)) {
      setError("Selecciona un término de hasta 160 caracteres en el texto.");
      return;
    }
    const index = block.glossary.findIndex(
      (item) => item.term.toLowerCase() === term.toLowerCase(),
    );
    if (index >= 0) start(block.glossary[index], index);
    else start({ term, definition: "", reference: "" });
  }
  function saveEntry() {
    if (!entry?.definition.trim()) {
      setError("Escribe una definición.");
      return;
    }
    const glossary = [...block.glossary];
    if (editing === undefined) glossary.push(entry);
    else glossary[editing] = entry;
    onChange({ ...block, glossary });
    setEntry(null);
    setError("");
  }
  return (
    <div className={styles.fields}>
      <label>
        Texto de lectura
        <textarea
          ref={reading}
          rows={9}
          value={block.text}
          onChange={(event) => onChange({ ...block, text: event.target.value })}
        />
      </label>
      <button type="button" onClick={fromSelection}>
        Definir selección
      </button>
      {block.glossary.length > 0 && (
        <ul className={styles.entries} aria-label="Términos definidos">
          {block.glossary.map((item, index) => (
            <li key={item.term}>
              <span>{item.term}</span>
              <button
                type="button"
                onClick={() => start(item, index)}
                aria-label={`Editar ${item.term}`}
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange({
                    ...block,
                    glossary: block.glossary.filter(
                      (_, position) => index !== position,
                    ),
                  });
                  setEntry(null);
                  setError("");
                }}
                aria-label={`Eliminar ${item.term}`}
              >
                Eliminar
              </button>
            </li>
          ))}
        </ul>
      )}
      {entry && (
        <fieldset className={styles.fields}>
          <legend>{entry.term}</legend>
          <label>
            Definición
            <textarea
              value={entry.definition}
              rows={3}
              maxLength={4000}
              onChange={(event) =>
                setEntry({ ...entry, definition: event.target.value })
              }
            />
          </label>
          <label>
            Referencia (opcional)
            <input
              value={entry.reference}
              maxLength={1000}
              onChange={(event) =>
                setEntry({ ...entry, reference: event.target.value })
              }
            />
          </label>
          <div className={styles.actions}>
            <button type="button" onClick={saveEntry}>
              Aplicar definición
            </button>
            <button
              type="button"
              onClick={() => {
                setEntry(null);
                setError("");
              }}
            >
              Cancelar definición
            </button>
          </div>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
