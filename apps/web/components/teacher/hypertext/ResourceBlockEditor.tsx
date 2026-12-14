"use client";

import { resourceCategories, type ResourceBlock } from "./topic-learning-types";
import styles from "./topic-learning.module.css";

export function ResourceBlockEditor({
  block,
  onChange,
}: {
  block: ResourceBlock;
  onChange: (block: ResourceBlock) => void;
}) {
  return (
    <div className={styles.fields}>
      <label>
        Categoría
        <select
          value={block.category}
          onChange={(event) => {
            const category = resourceCategories.find(
              (item) => item === event.target.value,
            );
            if (category) onChange({ ...block, category });
          }}
        >
          {resourceCategories.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
      </label>
      <label>
        Descripción (opcional)
        <textarea
          rows={3}
          maxLength={6000}
          value={block.description}
          onChange={(event) =>
            onChange({ ...block, description: event.target.value })
          }
        />
      </label>
      <label>
        URL del recurso
        <input
          type="url"
          maxLength={2000}
          value={block.url}
          onChange={(event) => onChange({ ...block, url: event.target.value })}
        />
      </label>
      <label>
        Referencia (opcional)
        <input
          maxLength={1000}
          value={block.reference}
          onChange={(event) =>
            onChange({ ...block, reference: event.target.value })
          }
        />
      </label>
    </div>
  );
}
