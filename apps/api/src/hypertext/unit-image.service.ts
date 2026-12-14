import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { R2Service } from '../storage/r2.service';
import { topicHasContent } from './topic-learning-content';
import type { UnitImageAttribution } from './openverse-images.service';
import { maxUnitImageBytes } from './remote-unit-image.service';

const attributionSuffix = '.attribution.json';
const isOnlineImage = (key: string) =>
  /\/openverse-[a-f0-9-]+\.webp$/i.test(key);

@Injectable()
export class UnitImageService {
  constructor(
    private readonly db: PrismaService,
    private readonly storage: R2Service,
  ) {}
  private prefix(userId: string) {
    return `users/${userId}/unit-images/`;
  }
  private async deleteStoredImage(key: string) {
    await Promise.allSettled([
      this.storage.deleteFile(key),
      ...(isOnlineImage(key)
        ? [this.storage.deleteFile(key + attributionSuffix)]
        : []),
    ]);
  }
  private async replace(
    hypertextId: string,
    unitId: string,
    userId: string,
    imageUrl: string | null,
  ) {
    const result = await this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
        const unit = await tx.unit.findFirst({
          where: { id: unitId, hypertextId, hypertext: { userId } },
        });
        if (!unit) throw new NotFoundException('Unidad no encontrada.');
        if (
          imageUrl?.startsWith(this.prefix(userId)) &&
          !unit.imageUrl?.startsWith(this.prefix(userId))
        ) {
          const count = await tx.unit.count({
            where: {
              hypertext: { userId },
              imageUrl: { startsWith: this.prefix(userId) },
            },
          });
          if (count >= 200)
            throw new BadRequestException(
              'Has alcanzado el límite de 200 imágenes propias para unidades. Puedes usar la biblioteca.',
            );
        }
        return {
          previous: unit.imageUrl,
          unit: await tx.unit.update({
            where: { id: unitId },
            data: { imageUrl },
          }),
        };
      },
      { maxWait: 10000, timeout: 30000 },
    );
    if (
      result.previous?.startsWith(this.prefix(userId)) &&
      result.previous !== imageUrl
    ) {
      await this.deleteStoredImage(result.previous);
    }
    return result.unit;
  }
  select(
    hypertextId: string,
    unitId: string,
    userId: string,
    imageUrl: string | null,
  ) {
    return this.replace(hypertextId, unitId, userId, imageUrl);
  }
  async assertOwner(hypertextId: string, unitId: string, userId: string) {
    const owned = await this.db.unit.findFirst({
      where: { id: unitId, hypertextId, hypertext: { userId } },
      select: { id: true },
    });
    if (!owned) throw new NotFoundException('Unidad no encontrada.');
  }
  async upload(
    hypertextId: string,
    unitId: string,
    userId: string,
    file?: Express.Multer.File,
  ) {
    await this.assertOwner(hypertextId, unitId, userId);
    if (!file || file.size > maxUnitImageBytes)
      throw new BadRequestException('Selecciona una imagen de hasta 2 MB.');
    return this.store(hypertextId, unitId, userId, file.buffer);
  }
  async store(
    hypertextId: string,
    unitId: string,
    userId: string,
    buffer: Buffer,
    attribution?: UnitImageAttribution,
  ) {
    if (buffer.length > maxUnitImageBytes)
      throw new BadRequestException('Selecciona una imagen de hasta 2 MB.');
    let image: Buffer;
    try {
      const input = sharp(buffer, {
        limitInputPixels: 16_000_000,
        animated: false,
      });
      const metadata = await input.metadata();
      if (!['png', 'jpeg', 'webp'].includes(metadata.format ?? ''))
        throw new Error();
      image = await input
        .rotate()
        .resize(1400, 1000, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequestException(
        'La imagen debe ser un PNG, JPG o WEBP válido.',
      );
    }
    const key = `${this.prefix(userId)}${unitId}/${attribution ? 'openverse-' : ''}${randomUUID()}.webp`;
    try {
      await this.storage.uploadFile(key, image, 'image/webp');
      if (attribution) {
        await this.storage.uploadFile(
          key + attributionSuffix,
          Buffer.from(JSON.stringify(attribution)),
          'application/json',
        );
      }
      return await this.replace(hypertextId, unitId, userId, key);
    } catch (error) {
      await this.deleteStoredImage(key);
      throw error;
    }
  }
  async read(unitId: string, userId?: string) {
    return this.storage.getFile(await this.accessibleKey(unitId, userId));
  }
  async readAttribution(unitId: string, userId?: string) {
    const key = await this.accessibleKey(unitId, userId);
    if (!isOnlineImage(key))
      throw new NotFoundException('La imagen carece de créditos de Openverse.');
    const { Body } = await this.storage.getFile(key + attributionSuffix);
    if (!Body)
      throw new NotFoundException('Créditos de imagen no encontrados.');
    if (Body instanceof Readable) {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of Body as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > 16 * 1024)
          throw new NotFoundException('Créditos de imagen no disponibles.');
        chunks.push(chunk);
      }
      return JSON.parse(
        Buffer.concat(chunks).toString('utf8'),
      ) as UnitImageAttribution;
    }
    return JSON.parse(await Body.transformToString()) as UnitImageAttribution;
  }
  private async accessibleKey(unitId: string, userId?: string) {
    const unit = await this.db.unit.findFirst({
      where: {
        id: unitId,
        OR: [
          ...(userId ? [{ hypertext: { userId } }] : []),
          {
            topics: { some: topicHasContent },
            hypertext: {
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
        ],
      },
      include: { hypertext: { select: { userId: true } } },
    });
    if (!unit?.imageUrl?.startsWith(this.prefix(unit.hypertext.userId)))
      throw new NotFoundException('Imagen no encontrada.');
    return unit.imageUrl;
  }
}
