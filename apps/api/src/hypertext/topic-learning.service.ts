import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { IsArray, IsString, MaxLength } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Readable, addAbortSignal } from 'node:stream';
import { PdfHypertextExtractor } from '../material/extractor/pdf-hypertext.extractor';
import { PrismaService } from '../prisma/prisma.service';
import { R2Service } from '../storage/r2.service';
import { contentError, parseLearningBlocks } from './topic-learning-content';
import type { Prisma } from '@prisma/client';

export class SaveTopicLearningDto {
  @IsString() @MaxLength(100) revision!: string;
  @IsArray() blocks!: unknown[];
}

const selection = { revision: true, blocks: true } as const;
const mediaSelection = {
  id: true,
  name: true,
  type: true,
  url: true,
  mimeType: true,
  size: true,
} as const;
const pdfLimit = 20 * 1024 * 1024;

function caseMediaWhere(hypertextId: string): Prisma.MaterialWhereInput {
  return {
    topic: { unit: { hypertextId } },
    type: { in: ['IMAGE', 'VIDEO'] },
    url: { not: null },
  };
}

@Injectable()
export class TopicLearningService {
  constructor(
    private readonly db: PrismaService,
    private readonly storage: R2Service,
    private readonly pdf: PdfHypertextExtractor,
  ) {}

  async read(hypertextId: string, topicId: string, userId: string) {
    const topic = await this.db.topic.findFirst({
      where: { id: topicId, unit: { hypertextId, hypertext: { userId } } },
      select: { learningContent: { select: selection } },
    });
    if (!topic) throw new NotFoundException('Tema no encontrado.');
    const media = await this.db.material.findMany({
      where: caseMediaWhere(hypertextId),
      select: mediaSelection,
      orderBy: { name: 'asc' },
    });
    return {
      ...(topic.learningContent ?? { revision: '', blocks: [] }),
      media,
    };
  }

  async readPublic(slug: string, topicId: string) {
    const content = await this.db.topicLearningContent.findFirst({
      where: {
        topicId,
        topic: {
          unit: {
            hypertext: {
              slug,
              isPublished: true,
              subject: {
                career: {
                  faculty: {
                    approvalStatus: 'APPROVED',
                    university: { approvalStatus: 'APPROVED' },
                  },
                },
              },
            },
          },
        },
      },
      select: {
        blocks: true,
        topic: { select: { unit: { select: { hypertextId: true } } } },
      },
    });
    if (!content) throw new NotFoundException('Contenido no encontrado.');
    const { blocks } = content;
    const ids = Array.isArray(blocks)
      ? blocks.flatMap((value) => {
          const block = value as Prisma.JsonObject;
          return block.kind === 'case' && Array.isArray(block.mediaIds)
            ? block.mediaIds.filter(
                (id): id is string => typeof id === 'string',
              )
            : [];
        })
      : [];
    const media = ids.length
      ? await this.db.material.findMany({
          where: {
            ...caseMediaWhere(content.topic.unit.hypertextId),
            id: { in: ids },
          },
          select: mediaSelection,
        })
      : [];
    return { blocks, media };
  }

  async save(
    hypertextId: string,
    topicId: string,
    userId: string,
    dto: SaveTopicLearningDto,
  ) {
    return this.db.$transaction(async (tx) => {
      // Serialize authoring with material reassignment for this owner.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const topic = await tx.topic.findFirst({
        where: { id: topicId, unit: { hypertextId, hypertext: { userId } } },
        select: {
          learningContent: { select: { revision: true } },
          materials: { select: { id: true, type: true, mimeType: true } },
        },
      });
      if (!topic) throw new NotFoundException('Tema no encontrado.');
      if (dto.revision !== (topic.learningContent?.revision ?? ''))
        throw new ConflictException(
          'El tema cambió en otra sesión. Vuelve a abrir el editor antes de guardar.',
        );
      const types = new Map(
        topic.materials.map((item) => [
          item.id,
          item.mimeType === 'application/pdf' ? 'PDF' : item.type,
        ]),
      );
      const media = await tx.material.findMany({
        where: caseMediaWhere(hypertextId),
        select: mediaSelection,
        orderBy: { name: 'asc' },
      });
      const blocks = parseLearningBlocks(
        dto.blocks,
        types,
        new Set(media.map((item) => item.id)),
      );
      if (blocks.length === 0) {
        await tx.topicLearningContent.deleteMany({ where: { topicId } });
        return { revision: '', blocks, media };
      }
      const revision = randomUUID();
      const content = await tx.topicLearningContent.upsert({
        where: { topicId },
        create: { topicId, blocks, revision },
        update: { blocks, revision },
        select: selection,
      });
      return { ...content, media };
    });
  }

  async extract(
    hypertextId: string,
    topicId: string,
    materialId: string,
    userId: string,
  ) {
    const material = await this.db.material.findFirst({
      where: {
        id: materialId,
        topicId,
        topic: { unit: { hypertextId, hypertext: { userId } } },
      },
      select: { type: true, mimeType: true, url: true },
    });
    if (!material) throw new NotFoundException('Documento no encontrado.');
    if (
      (material.type !== 'PDF' && material.mimeType !== 'application/pdf') ||
      !material.url ||
      /^https?:/i.test(material.url)
    )
      return contentError('La conversión admite PDF cargados en este tema.');

    const data = await this.downloadPdf(material.url);
    const result = await this.pdf.extract(data, true);
    const pages = result.pages ?? [];
    if (!pages.some((page) => page.text.trim()))
      return contentError(
        'El PDF carece de texto extraíble. Puedes conservar el original y escribir la lectura manualmente.',
      );
    return { pages, totalPages: result.totalPages };
  }

  private async downloadPdf(key: string) {
    const signal = AbortSignal.timeout(15_000);
    const chunks: Buffer[] = [];
    let bytes = 0;
    try {
      const file = await this.storage.getFile(key, undefined, signal);
      const body = file.Body;
      if (!(body instanceof Readable))
        throw new NotFoundException('Documento no encontrado.');
      if ((file.ContentLength ?? 0) > pdfLimit) {
        body.destroy();
        return contentError('El PDF supera el límite de 20 MB.');
      }
      addAbortSignal(signal, body);
      for await (const chunk of body as AsyncIterable<Uint8Array>) {
        bytes += chunk.length;
        if (bytes > pdfLimit)
          return contentError('El PDF supera el límite de 20 MB.');
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks, bytes);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof Error && error.name === 'NoSuchKey')
        throw new NotFoundException('Documento no encontrado.');
      throw new ServiceUnavailableException(
        'No se pudo descargar el PDF del almacenamiento. Intenta de nuevo.',
      );
    }
  }
}
