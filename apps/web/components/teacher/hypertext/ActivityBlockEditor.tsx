"use client";

import type { ActivityBlock } from "./topic-learning-types";
import styles from "./topic-learning.module.css";

export function newActivity(kind: ActivityBlock["kind"]): ActivityBlock {
  const common = { id: crypto.randomUUID(), prompt: "", feedback: "" };
  if (kind === "quiz")
    return {
      ...common,
      kind,
      title: "Selección múltiple",
      choices: [
        { label: "", correct: true },
        { label: "", correct: false },
      ],
    };
  return {
    ...common,
    kind,
    title: "Relación de columnas",
    pairs: [
      { left: "", right: "" },
      { left: "", right: "" },
    ],
  };
}

export function ActivityBlockEditor({
  block,
  onChange,
}: {
  block: ActivityBlock;
  onChange: (block: ActivityBlock) => void;
}) {
  return (
    <div className={styles.fields}>
      <label>
        Enunciado
        <textarea
          rows={3}
          maxLength={5000}
          value={block.prompt}
          onChange={(event) =>
            onChange({ ...block, prompt: event.target.value })
          }
        />
      </label>
      {block.kind === "quiz" ? (
        <>
          {block.choices.map((choice, index) => (
            <fieldset className={styles.fields} key={index}>
              <legend>Opción {index + 1}</legend>
              <label>
                Texto de la opción
                <input
                  maxLength={1000}
                  value={choice.label}
                  onChange={(event) =>
                    onChange({
                      ...block,
                      choices: block.choices.map((item, position) =>
                        position === index
                          ? { ...item, label: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={choice.correct}
                  onChange={(event) =>
                    onChange({
                      ...block,
                      choices: block.choices.map((item, position) =>
                        position === index
                          ? { ...item, correct: event.target.checked }
                          : item,
                      ),
                    })
                  }
                />
                Es correcta
              </label>
              <button
                type="button"
                disabled={block.choices.length <= 2}
                onClick={() =>
                  onChange({
                    ...block,
                    choices: block.choices.filter(
                      (_, position) => position !== index,
                    ),
                  })
                }
              >
                Quitar opción
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            disabled={block.choices.length >= 20}
            onClick={() =>
              onChange({
                ...block,
                choices: [...block.choices, { label: "", correct: false }],
              })
            }
          >
            Añadir opción
          </button>
        </>
      ) : (
        <>
          {block.pairs.map((pair, index) => (
            <fieldset className={styles.fields} key={index}>
              <legend>Pareja {index + 1}</legend>
              {(["left", "right"] as const).map((side) => (
                <label key={side}>
                  {side === "left" ? "Columna izquierda" : "Columna derecha"}
                  <input
                    value={pair[side]}
                    maxLength={600}
                    onChange={(event) =>
                      onChange({
                        ...block,
                        pairs: block.pairs.map((item, position) =>
                          position === index
                            ? { ...item, [side]: event.target.value }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
              ))}
              <button
                type="button"
                disabled={block.pairs.length <= 2}
                onClick={() =>
                  onChange({
                    ...block,
                    pairs: block.pairs.filter(
                      (_, position) => position !== index,
                    ),
                  })
                }
              >
                Quitar pareja
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            disabled={block.pairs.length >= 20}
            onClick={() =>
              onChange({
                ...block,
                pairs: [...block.pairs, { left: "", right: "" }],
              })
            }
          >
            Añadir pareja
          </button>
        </>
      )}
      <label>
        Retroalimentación
        <textarea
          rows={3}
          maxLength={6000}
          value={block.feedback}
          onChange={(event) =>
            onChange({ ...block, feedback: event.target.value })
          }
        />
      </label>
    </div>
  );
}
