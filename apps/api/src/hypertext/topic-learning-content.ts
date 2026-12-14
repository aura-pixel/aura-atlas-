import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

export const topicHasContent: Prisma.TopicWhereInput = {
  OR: [{ materials: { some: {} } }, { learningContent: { isNot: null } }],
};

export function contentError(message: string): never {
  throw new BadRequestException(message);
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return contentError('El contenido del tema no es válido.');
  return value as Record<string, unknown>;
}

function list(value: unknown, max: number, min = 0): unknown[] {
  if (!Array.isArray(value) || value.length > max || value.length < min)
    return contentError('La cantidad de elementos del bloque no es válida.');
  return value as unknown[];
}

function field(value: unknown, max: number, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    return contentError(`Revisa el campo «${label}».`);
  return value;
}

function optionalField(value: unknown, max: number, label: string) {
  return value === undefined || (typeof value === 'string' && !value.trim())
    ? ''
    : field(value, max, label);
}

function blockId(value: unknown) {
  const id = field(value, 100, 'identificador');
  if (!/^[a-zA-Z0-9_-]+$/.test(id))
    return contentError('El identificador del bloque no es válido.');
  return id;
}

function webUrl(value: unknown, httpsOnly = false) {
  const raw = field(value, 2000, 'enlace');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return contentError('Escribe una URL completa.');
  }
  if (
    !(httpsOnly
      ? url.protocol === 'https:'
      : ['http:', 'https:'].includes(url.protocol)) ||
    url.username ||
    url.password
  )
    return contentError(
      httpsOnly
        ? 'La imagen debe usar una URL HTTPS.'
        : 'Usa una URL HTTP o HTTPS.',
    );
  return url.href;
}

function uniqueLabels(labels: string[]) {
  return (
    new Set(labels.map((label) => label.trim().toLowerCase())).size ===
    labels.length
  );
}

function parseActivity(
  input: Record<string, unknown>,
  id: string,
  title: string,
): Prisma.InputJsonObject {
  const prompt = field(input.prompt, 5000, 'enunciado');
  const feedback = field(input.feedback, 6000, 'retroalimentación');
  if (input.kind === 'quiz') {
    const choices = list(input.choices, 20, 2).map((value) => {
      const item = record(value);
      if (typeof item.correct !== 'boolean')
        return contentError('Indica si la opción es correcta.');
      return {
        label: field(item.label, 1000, 'opción'),
        correct: item.correct,
      };
    });
    if (
      !choices.some((choice) => choice.correct) ||
      !uniqueLabels(choices.map((choice) => choice.label))
    )
      return contentError(
        'Incluye opciones distintas y marca al menos una respuesta correcta.',
      );
    return { id, kind: 'quiz', title, prompt, feedback, choices };
  }
  if (input.kind !== 'matching')
    return contentError('Selecciona un tipo de actividad válido.');
  const pairs = list(input.pairs, 20, 2).map((value) => {
    const item = record(value);
    return {
      left: field(item.left, 600, 'columna izquierda'),
      right: field(item.right, 600, 'columna derecha'),
    };
  });
  if (
    !uniqueLabels(pairs.map((pair) => pair.right)) ||
    !uniqueLabels(pairs.map((pair) => pair.left))
  )
    return contentError('Cada elemento de una columna debe ser distinto.');
  return { id, kind: 'matching', title, prompt, feedback, pairs };
}

const resourceCategories = [
  'Artículo',
  'Libro',
  'Película',
  'Documental',
  'Herramienta',
  'Otro enlace',
];

export function parseLearningBlocks(
  value: unknown,
  materials: ReadonlyMap<string, string>,
  caseMedia: ReadonlySet<string>,
): Prisma.InputJsonObject[] {
  const ids = new Set<string>();
  return list(value, 400).map((item) => {
    const input = record(item);
    const id = blockId(input.id);
    if (ids.has(id))
      return contentError('Hay dos bloques con el mismo identificador.');
    ids.add(id);
    const title = field(input.title, 250, 'título');
    if (input.kind === 'quiz' || input.kind === 'matching')
      return parseActivity(input, id, title);
    if (input.kind === 'resource') {
      const category = field(input.category, 30, 'categoría');
      if (!resourceCategories.includes(category))
        return contentError('Elige una categoría válida.');
      return {
        id,
        kind: 'resource',
        title,
        category,
        url: webUrl(input.url),
        description: optionalField(input.description, 6000, 'descripción'),
        reference: optionalField(input.reference, 1000, 'referencia'),
      };
    }
    if (input.kind === 'case') {
      const description = field(
        input.description,
        20000,
        'descripción del caso',
      );
      const sections = list(input.sections, 20).map((value) => {
        const item = record(value);
        return {
          title: field(item.title, 250, 'sección del caso'),
          text: field(item.text, 20000, 'texto de la sección'),
        };
      });
      const mediaIds = [
        ...new Set(
          list(input.mediaIds, 20).map((value) => {
            const materialId = field(value, 100, 'medio del caso');
            if (!caseMedia.has(materialId))
              return contentError(
                'La imagen o el video debe pertenecer a este hipertexto.',
              );
            return materialId;
          }),
        ),
      ];
      const imageUrl = input.imageUrl ? webUrl(input.imageUrl, true) : '';
      const imageAlt = imageUrl
        ? field(input.imageAlt, 500, 'texto alternativo de la imagen')
        : '';
      const activities = list(input.activities, 20).map((value) => {
        const activity = record(value);
        const activityId = blockId(activity.id);
        if (ids.has(activityId))
          return contentError('Hay actividades con identificadores repetidos.');
        ids.add(activityId);
        return parseActivity(
          activity,
          activityId,
          field(activity.title, 250, 'título de actividad'),
        );
      });
      const references = list(input.references, 20).map((value) =>
        field(value, 1000, 'referencia'),
      );
      return {
        id,
        kind: 'case',
        title,
        description,
        sections,
        mediaIds,
        imageUrl,
        imageAlt,
        activities,
        references,
      };
    }
    if (input.kind !== 'reading')
      return contentError('El tipo de bloque no existe.');
    const text = field(input.text, 2_000_000, 'lectura');
    const terms = new Set<string>();
    const glossary = list(input.glossary, 100).map((entry) => {
      const item = record(entry);
      const term = field(item.term, 160, 'término').trim();
      const key = term.toLowerCase();
      if (terms.has(key))
        return contentError('Hay un término repetido en el glosario.');
      terms.add(key);
      return {
        term,
        definition: field(item.definition, 4000, 'definición'),
        reference: optionalField(item.reference, 1000, 'referencia'),
      };
    });
    const sourceMaterialId = optionalField(
      input.sourceMaterialId,
      100,
      'PDF original',
    );
    if (sourceMaterialId && materials.get(sourceMaterialId) !== 'PDF')
      return contentError('El PDF original ya no pertenece a este tema.');
    return { id, kind: 'reading', title, text, glossary, sourceMaterialId };
  });
}

export async function moveMaterialReadings(
  tx: Prisma.TransactionClient,
  materialId: string,
  fromTopic: string,
  toTopic: string,
) {
  const source = await tx.topicLearningContent.findUnique({
    where: { topicId: fromTopic },
    select: { blocks: true },
  });
  if (!Array.isArray(source?.blocks)) return;
  const isReadingOfMaterial = (block: Prisma.JsonValue) =>
    block &&
    typeof block === 'object' &&
    !Array.isArray(block) &&
    block.kind === 'reading' &&
    block.sourceMaterialId === materialId;
  const moving = source.blocks.filter(isReadingOfMaterial);
  if (moving.length === 0) return;

  const destination = await tx.topicLearningContent.findUnique({
    where: { topicId: toTopic },
    select: { blocks: true },
  });
  const existing = Array.isArray(destination?.blocks) ? destination.blocks : [];
  const usedIds = new Set(
    existing.flatMap((block) => {
      const data = block as Prisma.JsonObject;
      if (data.kind !== 'case' || !Array.isArray(data.activities)) return [data.id];
      return [
        data.id,
        ...data.activities.map((activity) => (activity as Prisma.JsonObject).id),
      ];
    }),
  );
  const next = [
    ...existing,
    ...moving.map((block) => {
      const data = block as Prisma.JsonObject;
      return usedIds.has(data.id) ? { ...data, id: randomUUID() } : data;
    }),
  ];
  if (
    next.length > 400 ||
    Buffer.byteLength(JSON.stringify(next)) > 9 * 1024 * 1024
  )
    return contentError('La lectura supera la capacidad del tema de destino.');
  const revision = randomUUID();
  await tx.topicLearningContent.upsert({
    where: { topicId: toTopic },
    create: { topicId: toTopic, revision, blocks: next },
    update: { revision, blocks: next },
  });
  const remaining = source.blocks.filter(
    (block) => !isReadingOfMaterial(block),
  );
  if (remaining.length) {
    await tx.topicLearningContent.update({
      where: { topicId: fromTopic },
      data: { blocks: remaining, revision: randomUUID() },
    });
  } else {
    await tx.topicLearningContent.delete({ where: { topicId: fromTopic } });
  }
}
