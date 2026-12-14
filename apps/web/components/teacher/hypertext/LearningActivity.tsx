"use client";

import { useId, useState, type FormEvent } from "react";
import type {
  ActivityBlock,
  MatchingBlock,
  QuizBlock,
} from "./topic-learning-types";
import styles from "./topic-learning.module.css";

function Feedback({ result, text }: { result: boolean | null; text: string }) {
  if (result === null) return null;
  return (
    <div className={styles.feedback} role="status">
      <strong>{result ? "Respuesta correcta" : "Revisa tu respuesta"}</strong>
      <p>{text}</p>
    </div>
  );
}

function Quiz({ block }: { block: QuizBlock }) {
  const name = useId();
  const [selected, setSelected] = useState<number[]>([]);
  const [result, setResult] = useState<boolean | null>(null);
  const multiple = block.choices.filter((choice) => choice.correct).length > 1;
  function check(event: FormEvent) {
    event.preventDefault();
    setResult(
      block.choices.every(
        (choice, index) => choice.correct === selected.includes(index),
      ),
    );
  }
  return (
    <form className={styles.activity} onSubmit={check}>
      <fieldset>
        <legend>{block.prompt}</legend>
        <p>
          {multiple
            ? "Selecciona todas las respuestas correctas."
            : "Selecciona una respuesta."}
        </p>
        {block.choices.map((choice, index) => (
          <label key={index}>
            <input
              type={multiple ? "checkbox" : "radio"}
              name={name}
              checked={selected.includes(index)}
              onChange={(event) => {
                const checked = event.target.checked;
                setSelected((current) =>
                  multiple
                    ? checked
                      ? [...current, index]
                      : current.filter((item) => item !== index)
                    : [index],
                );
                setResult(null);
              }}
            />
            {choice.label}
          </label>
        ))}
      </fieldset>
      <div className={styles.actions}>
        <button type="submit" disabled={!selected.length}>
          Comprobar respuesta
        </button>
        {result !== null && (
          <button
            type="button"
            onClick={() => {
              setSelected([]);
              setResult(null);
            }}
          >
            Volver a intentar
          </button>
        )}
      </div>
      <Feedback result={result} text={block.feedback} />
    </form>
  );
}

function Matching({ block }: { block: MatchingBlock }) {
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [result, setResult] = useState<boolean | null>(null);
  const answers = block.pairs.map((pair) => pair.right);
  const options = [...answers.slice(1), answers[0]];
  return (
    <form
      className={styles.activity}
      onSubmit={(event) => {
        event.preventDefault();
        setResult(answers.every((answer, index) => selected[index] === answer));
      }}
    >
      <fieldset>
        <legend>{block.prompt}</legend>
        <p>Elige el elemento que completa cada relación.</p>
        {block.pairs.map((pair, index) => (
          <label key={index} className={styles.matching}>
            <span>{pair.left}</span>
            <select
              value={selected[index] ?? ""}
              onChange={(event) => {
                setResult(null);
                setSelected({ ...selected, [index]: event.target.value });
              }}
            >
              <option value="">Elige una relación</option>
              {options.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
        ))}
      </fieldset>
      <div className={styles.actions}>
        <button
          type="submit"
          disabled={!answers.every((_, index) => selected[index])}
        >
          Comprobar relaciones
        </button>
        {result !== null && (
          <button
            type="button"
            onClick={() => {
              setSelected({});
              setResult(null);
            }}
          >
            Volver a intentar
          </button>
        )}
      </div>
      <Feedback result={result} text={block.feedback} />
    </form>
  );
}

export function LearningActivity({ block }: { block: ActivityBlock }) {
  return block.kind === "quiz" ? (
    <Quiz block={block} />
  ) : (
    <Matching block={block} />
  );
}
