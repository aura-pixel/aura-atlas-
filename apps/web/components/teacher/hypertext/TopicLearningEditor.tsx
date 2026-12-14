"use client";

import { useEffect, useRef, useState } from "react";
import { patch, post } from "@/lib/api";
import type { AtlasTopic } from "./atlas-types";
import { ReadingBlockEditor } from "./ReadingBlockEditor";
import { ActivityBlockEditor, newActivity } from "./ActivityBlockEditor";
import { CaseBlockEditor } from "./CaseBlockEditor";
import { ResourceBlockEditor } from "./ResourceBlockEditor";
import type {
  LearningBlock,
  ReadingBlock,
  TopicLearningContent,
} from "./topic-learning-types";
import styles from "./topic-learning.module.css";

type ExtractedPdf = {
  pages: { num: number; text: string }[];
  totalPages: number;
};

export function TopicLearningEditor({
  topic,
  path,
  initial,
  onClose,
  onSaved,
}: {
  topic: AtlasTopic;
  path: string;
  initial: TopicLearningContent;
  onClose: () => void;
  onSaved: (value: TopicLearningContent) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [blocks, setBlocks] = useState(initial.blocks);
  const [selectedId, setSelectedId] = useState<string | undefined>(
    initial.blocks[0]?.id,
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const currentBlock = blocks.find((item) => item.id === selectedId);
  const index = blocks.findIndex((item) => item.id === selectedId);
  const dirty = blocks !== initial.blocks;
  const pdfs = topic.materials.filter(
    (item) =>
      (item.type === "PDF" || item.mimeType === "application/pdf") &&
      item.url &&
      !/^https?:/i.test(item.url),
  );

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    if (!dirty && !busy) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, busy]);

  function close() {
    if (busy) return;
    if (!dirty || window.confirm("¿Salir sin guardar el contenido del tema?"))
      onClose();
  }
  function append(newBlocks: LearningBlock[]) {
    setBlocks((current) => [...current, ...newBlocks]);
    setSelectedId(newBlocks[0]?.id);
  }
  function add(kind: LearningBlock["kind"]) {
    if (blocks.length >= 400) return;
    if (kind === "quiz" || kind === "matching") {
      append([newActivity(kind)]);
      return;
    }
    const id = crypto.randomUUID();
    switch (kind) {
      case "reading":
        append([
          {
            id,
            kind,
            title: "Lectura",
            text: "",
            glossary: [],
            sourceMaterialId: "",
          },
        ]);
        break;
      case "case":
        append([
          {
            id,
            kind,
            title: "Caso educativo",
            description: "",
            sections: [],
            mediaIds: [],
            imageUrl: "",
            imageAlt: "",
            activities: [],
            references: [],
          },
        ]);
        break;
      case "resource":
        append([
          {
            id,
            kind,
            title: "Recurso complementario",
            category: "Artículo",
            description: "",
            url: "",
            reference: "",
          },
        ]);
        break;
    }
  }
  function change(block: LearningBlock) {
    setBlocks((current) =>
      current.map((item) => (item.id === block.id ? block : item)),
    );
  }
  function move(offset: number) {
    const copy = [...blocks];
    const destination = index + offset;
    if (index < 0 || destination < 0 || destination >= copy.length) return;
    [copy[index], copy[destination]] = [copy[destination], copy[index]];
    setBlocks(copy);
  }
  async function convert(materialId: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const source = pdfs.find((item) => item.id === materialId);
      if (!source) return;
      const result = await post<ExtractedPdf>(
        `${path}/materials/${materialId}/reading`,
        {},
      );
      const pages = result.pages.filter((page) => page.text.trim());
      if (pages.length + blocks.length > 400)
        throw new Error(
          "La importación supera el límite de 400 bloques por tema.",
        );
      const imported: ReadingBlock[] = pages.map((page) => ({
        id: crypto.randomUUID(),
        kind: "reading",
        title: `${source.name.slice(0, 210)} · Página ${page.num}`,
        text: page.text,
        glossary: [],
        sourceMaterialId: materialId,
      }));
      append(imported);
      setNotice(
        `Se importaron ${pages.length} de ${result.totalPages} páginas. Revisa el orden del texto y corrige las tablas, fórmulas o imágenes con el PDF original como referencia.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No pudimos convertir el PDF.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await patch<TopicLearningContent>(`${path}/content`, {
        revision: initial.revision ?? "",
        blocks,
      });
      onSaved(result);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No pudimos guardar el tema.",
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className={styles.editor}
      aria-labelledby="topic-content-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className={styles.editorHeader}>
        <div>
          <h2 id="topic-content-title">Contenido del tema</h2>
          <p>
            {topic.number} · {topic.title}
          </p>
        </div>
        <button type="button" disabled={busy} onClick={close}>
          Cerrar
        </button>
      </header>
      <div className={styles.editorBody}>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <fieldset disabled={busy} className={styles.fields}>
          {pdfs.length > 0 && (
            <div className={styles.fields}>
              <h3>Documentos PDF</h3>
              <p>
                La lectura se construye con texto extraíble. Revisa columnas,
                tablas, fórmulas e imágenes contra el original.
              </p>
              {pdfs.map((pdf) => {
                const converted = blocks.some(
                  (block) =>
                    block.kind === "reading" &&
                    block.sourceMaterialId === pdf.id,
                );
                return (
                  <div className={styles.actions} key={pdf.id}>
                    <span>{pdf.name}</span>
                    {converted ? (
                      <button
                        type="button"
                        onClick={() => {
                          setBlocks(
                            blocks.filter(
                              (block) =>
                                block.kind !== "reading" ||
                                block.sourceMaterialId !== pdf.id,
                            ),
                          );
                          setSelectedId(undefined);
                        }}
                      >
                        Usar solo el original
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void convert(pdf.id)}
                      >
                        Convertir en lectura editable
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              disabled={blocks.length >= 400}
              onClick={() => add("reading")}
            >
              Añadir lectura
            </button>
            <button
              type="button"
              disabled={blocks.length >= 400}
              onClick={() => add("quiz")}
            >
              Añadir selección múltiple
            </button>
            <button
              type="button"
              disabled={blocks.length >= 400}
              onClick={() => add("matching")}
            >
              Añadir relación de columnas
            </button>
            <button
              type="button"
              disabled={blocks.length >= 400}
              onClick={() => add("case")}
            >
              Añadir caso
            </button>
            <button
              type="button"
              disabled={blocks.length >= 400}
              onClick={() => add("resource")}
            >
              Añadir recurso complementario
            </button>
          </div>
          {blocks.length > 0 && (
            <label>
              Bloque
              <select
                value={selectedId ?? ""}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                <option value="" disabled>
                  Selecciona un bloque
                </option>
                {blocks.map((item, position) => (
                  <option key={item.id} value={item.id}>
                    {position + 1}. {item.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {currentBlock && (
            <section key={currentBlock.id} className={styles.fields}>
              <label>
                Título del bloque
                <input
                  value={currentBlock.title}
                  maxLength={250}
                  onChange={(event) =>
                    change({ ...currentBlock, title: event.target.value })
                  }
                />
              </label>
              {currentBlock.kind === "reading" && (
                <ReadingBlockEditor block={currentBlock} onChange={change} />
              )}
              {(currentBlock.kind === "quiz" ||
                currentBlock.kind === "matching") && (
                <ActivityBlockEditor block={currentBlock} onChange={change} />
              )}
              {currentBlock.kind === "case" && (
                <CaseBlockEditor
                  block={currentBlock}
                  media={initial.media ?? []}
                  onChange={change}
                />
              )}
              {currentBlock.kind === "resource" && (
                <ResourceBlockEditor block={currentBlock} onChange={change} />
              )}
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={index <= 0}
                  onClick={() => move(-1)}
                >
                  Subir bloque
                </button>
                <button
                  type="button"
                  disabled={index >= blocks.length - 1}
                  onClick={() => move(1)}
                >
                  Bajar bloque
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const remaining = blocks.filter(
                      (item) => item.id !== currentBlock.id,
                    );
                    setBlocks(remaining);
                    setSelectedId(
                      remaining[Math.min(index, remaining.length - 1)]?.id,
                    );
                  }}
                >
                  Eliminar bloque
                </button>
              </div>
            </section>
          )}
        </fieldset>
      </div>
      <footer className={styles.editorFooter}>
        {busy && <span role="status">Procesando…</span>}
        <button
          type="button"
          disabled={busy || !dirty}
          onClick={() => void save()}
        >
          Guardar contenido
        </button>
      </footer>
    </dialog>
  );
}
