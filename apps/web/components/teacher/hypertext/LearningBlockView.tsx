"use client";

import { useState, type ReactNode } from "react";
import type { AtlasMaterial } from "./atlas-types";
import type { LearningBlock, ResourceBlock } from "./topic-learning-types";
import { GlossaryText } from "./GlossaryText";
import { LearningActivity } from "./LearningActivity";
import styles from "./topic-learning.module.css";

function CaseMedia({
  material,
  renderMaterial,
}: {
  material: AtlasMaterial;
  renderMaterial: (material: AtlasMaterial) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className={styles.caseDetails}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{material.name}</summary>
      {open && renderMaterial(material)}
    </details>
  );
}

export function LearningBlockView({
  block,
  media,
  renderMaterial,
}: {
  block: Exclude<LearningBlock, ResourceBlock>;
  media: AtlasMaterial[];
  renderMaterial: (material: AtlasMaterial) => ReactNode;
}) {
  switch (block.kind) {
    case "reading":
      return <GlossaryText text={block.text} glossary={block.glossary} />;
    case "quiz":
    case "matching":
      return <LearningActivity block={block} />;
    case "case":
      return (
        <article className={styles.case}>
          <div className={styles.prose}>{block.description}</div>
          {block.imageUrl && (
            <img
              className={styles.caseImage}
              src={block.imageUrl}
              alt={block.imageAlt}
              loading="lazy"
            />
          )}
          {block.sections.map((section, index) => (
            <details className={styles.caseDetails} key={index}>
              <summary>{section.title}</summary>
              <div className={styles.prose}>{section.text}</div>
            </details>
          ))}
          {block.mediaIds.map((id) => {
            const material = media.find((item) => item.id === id);
            return (
              material && (
                <CaseMedia
                  key={id}
                  material={material}
                  renderMaterial={renderMaterial}
                />
              )
            );
          })}
          {block.activities.map((activity) => (
            <section className={styles.caseDetails} key={activity.id}>
              <h4>{activity.title}</h4>
              <LearningActivity block={activity} />
            </section>
          ))}
          {!!block.references.length && (
            <section className={styles.caseDetails}>
              <h4>Referencias</h4>
              <ul>
                {block.references.map((reference, index) => (
                  <li key={index}>
                    {/^https?:\/\/\S+$/i.test(reference) ? (
                      <a
                        href={reference}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {reference}
                      </a>
                    ) : (
                      reference
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      );
  }
}

export function ComplementaryResources({
  resources,
}: {
  resources: ResourceBlock[];
}) {
  if (!resources.length) return null;
  return (
    <section
      className={styles.complementary}
      aria-label="Recursos complementarios"
    >
      <h3>Recursos complementarios</h3>
      <ul>
        {resources.map((resource) => (
          <li key={resource.id}>
            <span>{resource.category}</span>
            <a href={resource.url} target="_blank" rel="noopener noreferrer">
              {resource.title}
            </a>
            {resource.description && <p>{resource.description}</p>}
            {resource.reference && <small>{resource.reference}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}
