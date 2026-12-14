"use client";

import type { AtlasMaterial } from "./atlas-types";
import type { CaseBlock } from "./topic-learning-types";
import { ActivityBlockEditor, newActivity } from "./ActivityBlockEditor";
import styles from "./topic-learning.module.css";

export function CaseBlockEditor({
  block,
  media,
  onChange,
}: {
  block: CaseBlock;
  media: AtlasMaterial[];
  onChange: (block: CaseBlock) => void;
}) {
  return (
    <div className={styles.fields}>
      <label>
        Descripción del caso
        <textarea
          value={block.description}
          maxLength={20000}
          rows={4}
          onChange={(event) =>
            onChange({ ...block, description: event.target.value })
          }
        />
      </label>
      <label>
        URL de imagen (opcional)
        <input
          type="url"
          value={block.imageUrl}
          maxLength={2000}
          onChange={(event) =>
            onChange({ ...block, imageUrl: event.target.value })
          }
        />
      </label>
      {block.imageUrl && (
        <label>
          Texto alternativo de la imagen
          <input
            value={block.imageAlt}
            maxLength={500}
            onChange={(event) =>
              onChange({ ...block, imageAlt: event.target.value })
            }
          />
        </label>
      )}
      <fieldset className={styles.fields}>
        <legend>Imágenes y videos del hipertexto</legend>
        {media.length === 0 && (
          <p>Añade imágenes o videos en Contenidos para utilizarlos aquí.</p>
        )}
        {media.map((item) => (
          <label className={styles.check} key={item.id}>
            <input
              type="checkbox"
              checked={block.mediaIds.includes(item.id)}
              onChange={(event) =>
                onChange({
                  ...block,
                  mediaIds: event.target.checked
                    ? [...block.mediaIds, item.id]
                    : block.mediaIds.filter((id) => id !== item.id),
                })
              }
            />
            {item.name}
          </label>
        ))}
      </fieldset>
      {block.sections.map((section, index) => (
        <fieldset key={index} className={styles.fields}>
          <legend>Sección desplegable {index + 1}</legend>
          <label>
            Título de la sección
            <input
              value={section.title}
              maxLength={250}
              onChange={(event) =>
                onChange({
                  ...block,
                  sections: block.sections.map((item, position) =>
                    position === index
                      ? { ...item, title: event.target.value }
                      : item,
                  ),
                })
              }
            />
          </label>
          <label>
            Información de la sección
            <textarea
              value={section.text}
              rows={3}
              maxLength={20000}
              onChange={(event) =>
                onChange({
                  ...block,
                  sections: block.sections.map((item, position) =>
                    position === index
                      ? { ...item, text: event.target.value }
                      : item,
                  ),
                })
              }
            />
          </label>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...block,
                sections: block.sections.filter(
                  (_, position) => position !== index,
                ),
              })
            }
          >
            Quitar sección
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={block.sections.length >= 20}
        onClick={() =>
          onChange({
            ...block,
            sections: [...block.sections, { title: "", text: "" }],
          })
        }
      >
        Añadir sección desplegable
      </button>
      {block.activities.map((activity) => (
        <fieldset key={activity.id} className={styles.fields}>
          <legend>{activity.title}</legend>
          <label>
            Título de la actividad
            <input
              value={activity.title}
              maxLength={250}
              onChange={(event) =>
                onChange({
                  ...block,
                  activities: block.activities.map((item) =>
                    item.id === activity.id
                      ? { ...item, title: event.target.value }
                      : item,
                  ),
                })
              }
            />
          </label>
          <ActivityBlockEditor
            block={activity}
            onChange={(value) =>
              onChange({
                ...block,
                activities: block.activities.map((item) =>
                  item.id === activity.id ? value : item,
                ),
              })
            }
          />
          <button
            type="button"
            onClick={() =>
              onChange({
                ...block,
                activities: block.activities.filter(
                  (item) => item.id !== activity.id,
                ),
              })
            }
          >
            Quitar actividad
          </button>
        </fieldset>
      ))}
      <div className={styles.actions}>
        <button
          type="button"
          disabled={block.activities.length >= 20}
          onClick={() =>
            onChange({
              ...block,
              activities: [...block.activities, newActivity("quiz")],
            })
          }
        >
          Añadir pregunta al caso
        </button>
        <button
          type="button"
          disabled={block.activities.length >= 20}
          onClick={() =>
            onChange({
              ...block,
              activities: [...block.activities, newActivity("matching")],
            })
          }
        >
          Añadir relación al caso
        </button>
      </div>
      {block.references.map((reference, index) => (
        <div key={index} className={styles.actions}>
          <label>
            Referencia {index + 1}
            <input
              value={reference}
              maxLength={1000}
              onChange={(event) =>
                onChange({
                  ...block,
                  references: block.references.map((item, position) =>
                    position === index ? event.target.value : item,
                  ),
                })
              }
            />
          </label>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...block,
                references: block.references.filter(
                  (_, position) => position !== index,
                ),
              })
            }
          >
            Quitar referencia
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={block.references.length >= 20}
        onClick={() =>
          onChange({ ...block, references: [...block.references, ""] })
        }
      >
        Añadir referencia
      </button>
    </div>
  );
}
