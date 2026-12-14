"use client";

import { useState, type FormEvent } from "react";
import { Check, ImageIcon, Search } from "lucide-react";
import type { OnlineImageResult } from "./ImageCredit";
import styles from "./unit-image-picker.module.css";

export function OpenverseImageSearch({
  search,
  selected,
  onSelect,
  disabled,
}: {
  search: (query: string) => Promise<OnlineImageResult[]>;
  selected: OnlineImageResult | null;
  onSelect: (image: OnlineImageResult) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OnlineImageResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || loading || query.trim().length < 2) return;
    setLoading(true);
    setError("");
    setResults(null);
    try {
      setResults(await search(query.trim()));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No pudimos buscar imágenes.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.online}>
      <form
        className={styles.search}
        onSubmit={(event) => void submit(event)}
        aria-label="Buscar imágenes en Openverse"
      >
        <label htmlFor="openverse-unit-query">Palabras clave</label>
        <div>
          <input
            id="openverse-unit-query"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={100}
            disabled={disabled}
            placeholder="Ej. paisaje volcánico"
          />
          <button
            type="submit"
            disabled={disabled || loading || query.trim().length < 2}
          >
            <Search size={14} /> Buscar
          </button>
        </div>
      </form>
      <p className={styles.caption}>
        Openverse · CC0, dominio público y CC BY. JPG, PNG y WEBP de hasta 2 MB.
      </p>
      {loading && <p role="status">Buscando imágenes…</p>}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {results?.length === 0 && (
        <p role="status">
          No encontramos imágenes compatibles. Prueba con otras palabras.
        </p>
      )}
      {!!results?.length && (
        <div className={styles.grid} aria-label="Resultados de imágenes">
          {results.map((result) => (
            <button
              key={result.id}
              type="button"
              disabled={disabled}
              aria-label={`Seleccionar ${result.credit.title}`}
              aria-pressed={selected?.id === result.id}
              onClick={() => onSelect(result)}
            >
              <span className={styles.thumbnail} aria-hidden="true">
                <ImageIcon size={22} />
                <img
                  src={result.thumbnail}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              </span>
              <span>{result.credit.title}</span>
              <small>
                {result.credit.creator || result.credit.source} ·{" "}
                {result.credit.licenseLabel}
              </small>
              {selected?.id === result.id && <Check size={12} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
