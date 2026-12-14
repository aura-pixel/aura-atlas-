import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { maxUnitImageBytes, remoteImageUrl } from './remote-unit-image.service';

const licenses = ['cc0', 'pdm', 'by'] as const;
const pageSize = 20;
type License = (typeof licenses)[number];

export type ImageCredit = {
  title: string;
  creator: string;
  creatorUrl: string | null;
  source: string;
  sourceUrl: string;
  license: License;
  licenseLabel: string;
  licenseUrl: string;
};

export type UnitImageAttribution = ImageCredit & { alt: string };
type Candidate = { url: string; credit: ImageCredit; expiresAt: number };

export class SearchOpenverseImagesDto {
  @IsString() @MinLength(2) @MaxLength(100) q!: string;
}

export class ImportOpenverseImageDto {
  @IsString() @MaxLength(14000) selection!: string;
  @IsString() @MaxLength(250) alt!: string;
}

function link(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2000) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.href.length <= 2000
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function readResult(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const { id, license } = row;
  if (
    typeof id !== 'string' ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
    (license !== 'by' && license !== 'cc0' && license !== 'pdm') ||
    row.mature === true ||
    (typeof row.filesize === 'number' && row.filesize > maxUnitImageBytes)
  )
    return null;
  const url =
    typeof row.url === 'string' && row.url.length <= 2000
      ? remoteImageUrl(row.url)
      : null;
  const sourceUrl = link(row.foreign_landing_url);
  if (!url || url.href.length > 2000 || !sourceUrl) return null;
  const licenseUrl = link(row.license_url);
  const byVersion = licenseUrl?.match(
    /^https?:\/\/creativecommons\.org\/licenses\/by\/(1\.0|2\.0|2\.5|3\.0|4\.0)(?:\/[a-z-]+)?\/?$/i,
  )?.[1];
  if (license === 'by' && !byVersion) return null;
  const credit: ImageCredit = {
    title:
      typeof row.title === 'string'
        ? row.title.trim().slice(0, 300) || 'Imagen sin título'
        : 'Imagen sin título',
    creator:
      typeof row.creator === 'string' ? row.creator.trim().slice(0, 300) : '',
    creatorUrl: link(row.creator_url),
    source:
      typeof row.source === 'string'
        ? row.source.trim().slice(0, 100) || 'Openverse'
        : 'Openverse',
    sourceUrl,
    license,
    licenseLabel:
      license === 'cc0'
        ? 'CC0 1.0'
        : license === 'pdm'
          ? 'Dominio público'
          : `CC BY ${byVersion}`,
    licenseUrl:
      license === 'cc0'
        ? 'https://creativecommons.org/publicdomain/zero/1.0/'
        : license === 'pdm'
          ? 'https://creativecommons.org/publicdomain/mark/1.0/'
          : licenseUrl!.replace(/^http:/i, 'https:'),
  };
  return { id, url: url.href, credit };
}

@Injectable()
export class OpenverseImagesService {
  constructor(private readonly config: ConfigService) {}

  async search(query: string, userId: string, unitId: string) {
    const q = query.trim();
    if (q.length < 2)
      throw new BadRequestException(
        'Escribe al menos dos caracteres para buscar.',
      );
    const url = new URL('https://api.openverse.org/v1/images/');
    url.search = new URLSearchParams({
      q,
      license: 'cc0,pdm,by',
      extension: 'jpg,jpeg,png,webp',
      mature: 'false',
      page_size: String(pageSize),
    }).toString();
    let results: unknown[];
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Aura Atlas' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (response.status === 429) {
        await response.body?.cancel();
        throw new ServiceUnavailableException(
          'Openverse alcanzó su límite temporal. Inténtalo en un momento.',
        );
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error('Respuesta de búsqueda inválida');
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024 * 1024) {
          await reader.cancel();
          throw new Error('Respuesta de búsqueda demasiado grande');
        }
        chunks.push(value);
      }
      const result: unknown = JSON.parse(
        Buffer.concat(chunks).toString('utf8'),
      );
      if (
        !result ||
        typeof result !== 'object' ||
        !('results' in result) ||
        !Array.isArray(result.results)
      )
        throw new Error('Formato de búsqueda no válido');
      results = result.results;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'No pudimos consultar Openverse. Puedes volver a intentarlo.',
      );
    }
    const expiresAt = Date.now() + 20 * 60_000;
    return results
      .map(readResult)
      .filter((item) => item !== null)
      .sort(
        (a, b) => Number(a.credit.license === 'by') - Number(b.credit.license === 'by'),
      )
      .slice(0, pageSize)
      .map(({ id, credit, url }) => {
        const payload = Buffer.from(
          JSON.stringify({ url, credit, expiresAt }),
        ).toString('base64url');
        return {
          id,
          credit,
          thumbnail: `https://api.openverse.org/v1/images/${id}/thumb/`,
          selection: `${payload}.${this.sign(payload, userId, unitId).toString('base64url')}`,
        };
      });
  }

  resolveSelection(
    selection: string,
    userId: string,
    unitId: string,
  ): Candidate {
    const match = /^([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]{43})$/.exec(selection);
    const invalid = () =>
      new BadRequestException(
        'La selección venció o no es válida. Vuelve a buscar la imagen.',
      );
    if (!match) throw invalid();
    const signature = Buffer.from(match[2], 'base64url');
    if (!timingSafeEqual(signature, this.sign(match[1], userId, unitId)))
      throw invalid();
    const result = JSON.parse(
      Buffer.from(match[1], 'base64url').toString('utf8'),
    ) as Candidate;
    if (result.expiresAt <= Date.now()) throw invalid();
    return result;
  }

  private sign(payload: string, userId: string, unitId: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
      .update(JSON.stringify(['unit-openverse-v1', userId, unitId, payload]))
      .digest();
  }
}
