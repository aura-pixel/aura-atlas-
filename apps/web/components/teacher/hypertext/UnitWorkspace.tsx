"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ExternalLink,
  FileText,
  ImagePlus,
  Maximize2,
  Minimize2,
  Play,
} from "lucide-react";
import type { AtlasUnit, AtlasTopic, AtlasMaterial } from "./atlas-types";
import { API_URL } from "@/lib/config";
import { get } from "@/lib/api";
import { ImageCredit, type SavedImageCredit } from "./ImageCredit";
import { ComplementaryResources, LearningBlockView } from "./LearningBlockView";
import type {
  LearningBlock,
  TopicLearningContent,
} from "./topic-learning-types";
import styles from "./unit-workspace.module.css";

const MaterialViewer = dynamic(
  () => import("./MaterialViewer").then((module) => module.MaterialViewer),
  {
    loading: () => <p role="status">Cargando recurso…</p>,
  },
);
const TopicLearningEditor = dynamic(() =>
  import("./TopicLearningEditor").then((module) => module.TopicLearningEditor),
);

export function UnitWorkspace({
  unit,
  topic,
  material,
  blockId,
  hypertextId,
  publicSlug,
  editable,
  onContentChange,
  onBack,
  onPreviousUnit,
  onNextUnit,
  onTopic,
  onMaterial,
  onBlock,
  onImage,
  theme,
}: {
  unit: AtlasUnit;
  topic?: AtlasTopic;
  material?: AtlasMaterial;
  blockId?: string;
  hypertextId: string;
  publicSlug?: string;
  editable: boolean;
  onContentChange: (topicId: string, hasContent: boolean) => void;
  onBack: () => void;
  onPreviousUnit?: () => void;
  onNextUnit?: () => void;
  onTopic: (topic: AtlasTopic) => void;
  onMaterial: (topic: AtlasTopic, material: AtlasMaterial) => void;
  onBlock: (topic: AtlasTopic, blockId: string) => void;
  onImage?: () => void;
  theme: "LIGHT" | "DARK";
}) {
  const attributionPath = unit.imageAttributionPath;
  const { data: attribution } = useQuery({
    queryKey: ["unit-image-attribution", attributionPath],
    queryFn: () => get<SavedImageCredit>(attributionPath!),
    enabled: !!attributionPath,
    retry: false,
    staleTime: Infinity,
  });
  const selectedTopic = topic ?? unit.topics[0];
  const topicId = selectedTopic?.id;
  const privateBase = `/hypertexts/${encodeURIComponent(hypertextId)}/topics/${encodeURIComponent(topicId ?? "")}`;
  const publicBase =
    publicSlug &&
    `/hypertexts/public/${encodeURIComponent(publicSlug)}/topics/${encodeURIComponent(topicId ?? "")}`;
  const contentPath = selectedTopic?.learningContent
    ? editable
      ? privateBase
      : publicBase
    : undefined;
  const [loaded, setLoaded] = useState<{
    id: string;
    data: TopicLearningContent;
  }>();
  const [editing, setEditing] = useState<{
    id: string;
    data: TopicLearningContent;
  }>();
  const [opening, setOpening] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const topicPosition = unit.topics.findIndex(
    (item) => item.id === selectedTopic?.id,
  );
  const materials = selectedTopic?.materials ?? [];
  const authored = loaded?.id === topicId ? loaded?.data : undefined;
  const loadingLearning = Boolean(contentPath && !authored && !loadError);
  const blocks =
    authored?.blocks.filter((item) => item.kind !== "resource") ?? [];
  const resources =
    authored?.blocks.filter((item) => item.kind === "resource") ?? [];
  const block = blocks.find((item) => item.id === blockId);
  const source =
    block?.kind === "reading" &&
    materials.find((item) => item.id === block.sourceMaterialId);
  const entries = [
    ...blocks.map((item) => ({ block: item })),
    ...materials.map((item) => ({ material: item })),
  ];
  const position = entries.findIndex((entry) =>
    "block" in entry
      ? entry.block.id === block?.id
      : entry.material.id === material?.id,
  );
  const currentId = block?.id ?? material?.id;
  const viewer = useRef<HTMLDialogElement>(null);
  const readerHeading = useRef<HTMLHeadingElement>(null);
  const topicHeading = useRef<HTMLHeadingElement>(null);
  const focusReading = useRef(false);
  const focusTopic = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!contentPath || !topicId) return;
    let current = true;
    get<TopicLearningContent>(`${contentPath}/content`).then(
      (data) => {
        if (current) {
          setLoaded({ id: topicId, data });
          setLoadError("");
        }
      },
      (cause: Error) => {
        if (current) setLoadError(cause.message);
      },
    );
    return () => {
      current = false;
    };
  }, [contentPath, topicId, attempt]);
  useEffect(() => {
    if (!focusTopic.current) return;
    focusTopic.current = false;
    topicHeading.current?.focus();
  }, [topicId]);
  useEffect(() => {
    const changed = () =>
      setExpanded(
        document.fullscreenElement === viewer.current ||
          !!viewer.current?.matches(":modal"),
      );
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [expanded]);
  useEffect(() => {
    if (!currentId) return;
    if (focusReading.current) {
      focusReading.current = false;
      readerHeading.current?.focus({ preventScroll: true });
    }
    if (window.matchMedia("(max-width: 767px)").matches)
      viewer.current?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
  }, [currentId]);
  function openMaterial(item: AtlasMaterial) {
    if (!selectedTopic || item.id === material?.id) return;
    focusReading.current = true;
    onMaterial(selectedTopic, item);
  }
  function openBlock(item: LearningBlock) {
    if (!selectedTopic || item.id === block?.id) return;
    focusReading.current = true;
    onBlock(selectedTopic, item.id);
  }
  function move(offset: -1 | 1) {
    const next = entries[position + offset];
    if (next) {
      if ("block" in next) openBlock(next.block);
      else openMaterial(next.material);
      return;
    }
    const nextTopic = unit.topics[topicPosition + offset];
    if (nextTopic) selectTopic(nextTopic);
    else if (offset < 0) onPreviousUnit?.();
    else onNextUnit?.();
  }
  function selectTopic(item: AtlasTopic) {
    if (item.id === selectedTopic?.id) return;
    setLoadError("");
    focusTopic.current = true;
    onTopic(item);
  }
  async function openEditor() {
    if (opening || !topicId) return;
    setOpening(true);
    setLoadError("");
    try {
      const data = await get<TopicLearningContent>(`${privateBase}/content`);
      setEditing({ id: topicId, data });
    } catch (cause) {
      setLoadError(
        cause instanceof Error
          ? cause.message
          : "No pudimos abrir el contenido del tema.",
      );
    } finally {
      setOpening(false);
    }
  }
  function restoreViewer() {
    viewer.current?.setAttribute("open", "");
    setExpanded(false);
    viewer.current
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
  }
  async function toggleFullscreen() {
    setError("");
    const element = viewer.current;
    if (!element) return;
    try {
      if (document.fullscreenElement === element) {
        await document.exitFullscreen();
        return;
      }
      if (element.matches(":modal")) {
        element.close();
        return;
      }
      if (document.fullscreenEnabled && element.requestFullscreen) {
        try {
          await element.requestFullscreen();
          return;
        } catch {
          /* Use the in-page dialog when native fullscreen is unavailable. */
        }
      }
      element.removeAttribute("open");
      element.showModal();
      setExpanded(true);
    } catch {
      element.setAttribute("open", "");
      setError(
        "Tu navegador no pudo ampliar el recurso. Puedes seguir consultándolo aquí.",
      );
    }
  }
  function renderMaterial(item: AtlasMaterial) {
    return (
      <MaterialViewer
        key={item.id}
        material={item}
        theme={theme}
        embedded
        primaryColor={theme === "DARK" ? "#d6c7dc" : "#69526b"}
      />
    );
  }
  return (
    <div className={styles.workspace}>
      <aside className={styles.sidebar} aria-label="Temas de la unidad">
        <button type="button" className={styles.back} onClick={onBack}>
          <ArrowLeft size={14} /> Volver al mapa
        </button>
        <span className={styles.location}>
          <i /> Unidad {unit.number}
        </span>
        <h1>{unit.title}</h1>
        {unit.imageUrl && (
          <div className={styles.image}>
            <img
              src={unit.imageUrl}
              alt={attribution?.alt ?? `Imagen de ${unit.title}`}
            />
            {onImage && (
              <button
                type="button"
                onClick={onImage}
                aria-label={`Cambiar imagen de la unidad ${unit.number}`}
              >
                <ImagePlus size={15} />
              </button>
            )}
          </div>
        )}
        {attribution && (
          <div className={styles.imageCredit}>
            <ImageCredit credit={attribution} optimized />
          </div>
        )}
        {!unit.imageUrl && onImage && (
          <button className={styles.back} type="button" onClick={onImage}>
            <ImagePlus size={14} /> Imagen de la unidad
          </button>
        )}
        {unit.objective && (
          <details className={styles.objective}>
            <summary>Objetivo de esta unidad</summary>
            <p>{unit.objective}</p>
          </details>
        )}
        <h2>Temas</h2>
        <nav aria-label="Seleccionar tema" className={styles.topics}>
          {unit.topics.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-current={selectedTopic?.id === item.id ? "true" : undefined}
              onClick={() => selectTopic(item)}
            >
              <span>{item.number}</span>
              <strong>{item.title}</strong>
            </button>
          ))}
        </nav>
        {!unit.topics.length && (
          <p className={styles.empty}>Los temas están en preparación.</p>
        )}
      </aside>
      <div className={styles.content}>
        {selectedTopic ? (
          <>
            <section
              className={styles.resources}
              aria-label="Recursos del tema"
            >
              <span className={styles.eyebrow}>
                Tema {selectedTopic.number}
              </span>
              <h2 ref={topicHeading} tabIndex={-1}>
                {selectedTopic.title}
              </h2>
              {editable && (
                <button
                  type="button"
                  className={styles.editTopic}
                  disabled={opening}
                  onClick={() => void openEditor()}
                >
                  Editar contenido del tema
                </button>
              )}
              {loadError && (
                <p role="alert">
                  {loadError}{" "}
                  {contentPath && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoadError("");
                        setAttempt((value) => value + 1);
                      }}
                    >
                      Reintentar
                    </button>
                  )}
                </p>
              )}
              {loadingLearning && (
                <p role="status">Cargando índice de lectura…</p>
              )}
              {!!selectedTopic.subtopics?.length && (
                <details className={styles.subtopics}>
                  <summary>Subtemas</summary>
                  <ul>
                    {selectedTopic.subtopics.map((sub) => (
                      <li key={sub.id}>
                        <span>{sub.number}</span> {sub.title}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <nav
                className={styles.resourceList}
                aria-label="Índice de contenido"
              >
                {blocks.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={block?.id === item.id}
                    onClick={() => openBlock(item)}
                  >
                    <BookOpen size={18} strokeWidth={1.4} />
                    <span>{item.title}</span>
                  </button>
                ))}
                {selectedTopic.materials.map((item) => {
                  const external =
                    item.type === "LINK" || item.type === "ARTICLE";
                  const Icon = external
                    ? ExternalLink
                    : item.type === "VIDEO"
                      ? Play
                      : FileText;
                  const contents = (
                    <>
                      <Icon size={18} strokeWidth={1.4} />
                      <span>{item.name}</span>
                      {external && <ExternalLink size={12} />}
                    </>
                  );
                  if (external)
                    return (
                      <a
                        key={item.id}
                        href={
                          item.url?.match(/^https?:\/\//i)
                            ? item.url
                            : `${API_URL}/materials/file/${item.id}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${item.name} (abre en otra pestaña)`}
                      >
                        {contents}
                      </a>
                    );
                  return (
                    <button
                      type="button"
                      key={item.id}
                      aria-pressed={material?.id === item.id}
                      onClick={() => openMaterial(item)}
                    >
                      {contents}
                    </button>
                  );
                })}
              </nav>
              {!entries.length && !resources.length && !contentPath && (
                <p className={styles.empty}>
                  Todavía no hay recursos para este tema.
                </p>
              )}
            </section>
            {(entries.length > 0 || resources.length === 0) && (
              <dialog
                open
                role={expanded ? "dialog" : "region"}
                aria-modal={expanded || undefined}
                onClose={restoreViewer}
                ref={viewer}
                className={styles.viewer}
                aria-label="Visor del recurso"
                data-reading={!!block}
              >
                <div className={styles.viewerHeader}>
                  <h3 ref={readerHeading} tabIndex={-1}>
                    {block?.title ?? material?.name ?? "Tu espacio de lectura"}
                  </h3>
                  {(material || block) && (
                    <button
                      type="button"
                      onClick={() => void toggleFullscreen()}
                      aria-label={
                        expanded ? "Reducir recurso" : "Ampliar recurso"
                      }
                    >
                      {expanded ? (
                        <Minimize2 size={16} />
                      ) : (
                        <Maximize2 size={16} />
                      )}
                      {expanded ? "Volver" : "Ampliar"}
                    </button>
                  )}
                </div>
                {error && <p role="alert">{error}</p>}
                <div className={styles.viewerBody}>
                  {block ? (
                    <>
                      <LearningBlockView
                        key={block.id}
                        block={block}
                        media={authored?.media ?? []}
                        renderMaterial={renderMaterial}
                      />
                      {source && (
                        <button
                          className={styles.editTopic}
                          type="button"
                          onClick={() => openMaterial(source)}
                        >
                          Ver PDF original
                        </button>
                      )}
                    </>
                  ) : material ? (
                    renderMaterial(material)
                  ) : (
                    <div className={styles.placeholder}>
                      <BookOpen size={43} strokeWidth={1} />
                      <p>Selecciona un recurso para verlo aquí.</p>
                    </div>
                  )}
                </div>
              </dialog>
            )}
            <nav
              className={styles.readerNavigation}
              aria-label="Continuar la lectura"
            >
              <button
                type="button"
                disabled={
                  loadingLearning ||
                  (position < 1 && topicPosition < 1 && !onPreviousUnit)
                }
                onClick={() => move(-1)}
              >
                <ArrowLeft size={15} />
                {position > 0
                  ? "Contenido anterior"
                  : topicPosition > 0
                    ? "Tema anterior"
                    : "Unidad anterior"}
              </button>
              <button
                type="button"
                disabled={
                  loadingLearning ||
                  (position + 1 >= entries.length &&
                    topicPosition + 1 >= unit.topics.length &&
                    !onNextUnit)
                }
                onClick={() => move(1)}
              >
                {position + 1 < entries.length
                  ? currentId
                    ? "Contenido siguiente"
                    : "Comenzar lectura"
                  : topicPosition + 1 < unit.topics.length
                    ? "Tema siguiente"
                    : "Unidad siguiente"}
                <ArrowRight size={15} />
              </button>
            </nav>
            <ComplementaryResources resources={resources} />
            {editing?.id === selectedTopic.id && (
              <TopicLearningEditor
                topic={selectedTopic}
                path={privateBase}
                initial={editing.data}
                onClose={() => setEditing(undefined)}
                onSaved={(data) => {
                  setLoaded({ id: selectedTopic.id, data });
                  onContentChange(selectedTopic.id, data.blocks.length > 0);
                  setEditing(undefined);
                }}
              />
            )}
          </>
        ) : (
          <div className={styles.placeholder}>
            <BookOpen size={40} />
            <p>El contenido de esta unidad está en preparación.</p>
          </div>
        )}
      </div>
    </div>
  );
}
