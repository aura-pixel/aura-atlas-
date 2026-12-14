import type { AtlasMaterial } from "./atlas-types";

export type GlossaryEntry = {
  term: string;
  definition: string;
  reference: string;
};

export type ReadingBlock = {
  id: string;
  kind: "reading";
  title: string;
  text: string;
  glossary: GlossaryEntry[];
  sourceMaterialId: string;
};

export type QuizBlock = {
  id: string;
  kind: "quiz";
  title: string;
  prompt: string;
  choices: { label: string; correct: boolean }[];
  feedback: string;
};

export type MatchingBlock = {
  id: string;
  kind: "matching";
  title: string;
  prompt: string;
  pairs: { left: string; right: string }[];
  feedback: string;
};

export type ActivityBlock = QuizBlock | MatchingBlock;

export type CaseBlock = {
  id: string;
  kind: "case";
  title: string;
  description: string;
  sections: { title: string; text: string }[];
  mediaIds: string[];
  imageUrl: string;
  imageAlt: string;
  activities: ActivityBlock[];
  references: string[];
};

export const resourceCategories = [
  "Artículo",
  "Libro",
  "Película",
  "Documental",
  "Herramienta",
  "Otro enlace",
] as const;

export type ResourceBlock = {
  id: string;
  kind: "resource";
  title: string;
  description: string;
  category: (typeof resourceCategories)[number];
  url: string;
  reference: string;
};

export type LearningBlock =
  ReadingBlock | ActivityBlock | CaseBlock | ResourceBlock;
export type TopicLearningContent = {
  revision?: string;
  blocks: LearningBlock[];
  media?: AtlasMaterial[];
};
