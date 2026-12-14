import { BadRequestException, Injectable } from '@nestjs/common';
import { Resolver } from 'node:dns/promises';
import { get } from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { IncomingMessage } from 'node:http';

export const maxUnitImageBytes = 2 * 1024 * 1024;

const nonPublic = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  nonPublic.addSubnet(address, bits);
nonPublic.addAddress('168.63.129.16');

export function remoteImageUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    const host = url.hostname;
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      isIP(host.replace(/^\[|\]$/g, '')) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]*[a-z0-9])?$/i.test(
        host,
      ) ||
      /\.(?:localhost|local|internal|test|invalid|home\.arpa|onion)$/i.test(
        host,
      )
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

@Injectable()
export class RemoteUnitImageService {
  async download(value: string): Promise<Buffer> {
    const signal = AbortSignal.timeout(12_000);
    for (let redirects = 0; redirects <= 3; redirects++) {
      const url = remoteImageUrl(value);
      if (!url)
        throw new BadRequestException(
          'La imagen requiere un origen HTTPS público.',
        );
      const resolver = new Resolver({ timeout: 2400, tries: 1 });
      const cancel = () => resolver.cancel();
      signal.throwIfAborted();
      signal.addEventListener('abort', cancel, { once: true });
      let addresses: string[];
      try {
        addresses = await resolver.resolve4(url.hostname);
      } finally {
        signal.removeEventListener('abort', cancel);
      }
      if (
        !addresses.length ||
        addresses.some(
          (address) => isIP(address) !== 4 || nonPublic.check(address),
        )
      )
        throw new BadRequestException(
          'La imagen requiere un origen HTTPS público.',
        );

      // Connect to a checked IP without a second DNS lookup. The URL hostname
      // still supplies Host, SNI and TLS certificate verification.
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        const request = get(
          url,
          {
            signal,
            agent: false,
            family: 4,
            headers: {
              Accept: 'image/webp,image/png,image/jpeg',
              'Accept-Encoding': 'identity',
              'User-Agent': 'Aura Atlas',
            },
            lookup: (_hostname, options, callback) => {
              if (options.all)
                callback(null, [{ address: addresses[0], family: 4 }]);
              else callback(null, addresses[0], 4);
            },
          },
          resolve,
        );
        request.once('error', reject);
      });

      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        response.destroy();
        if (!response.headers.location || redirects === 3)
          throw new BadRequestException(
            'El proveedor redirigió demasiadas veces o no indicó un destino.',
          );
        value = new URL(response.headers.location, url).href;
        continue;
      }
      const contentType = response.headers['content-type']
        ?.split(';')[0]
        .trim()
        .toLowerCase();
      const encoding = response.headers['content-encoding'];
      if (
        status !== 200 ||
        (contentType &&
          ![
            'image/jpeg',
            'image/png',
            'image/webp',
            'application/octet-stream',
          ].includes(contentType)) ||
        (encoding && encoding.toLowerCase() !== 'identity')
      ) {
        response.destroy();
        throw new BadRequestException(
          'El proveedor no entregó una imagen JPG, PNG o WEBP.',
        );
      }
      if (Number(response.headers['content-length']) > maxUnitImageBytes) {
        response.destroy();
        throw new BadRequestException('Esta imagen supera el límite de 2 MB.');
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of response as AsyncIterable<Buffer>) {
        bytes += chunk.length;
        if (bytes > maxUnitImageBytes)
          throw new BadRequestException(
            'Esta imagen supera el límite de 2 MB.',
          );
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, bytes);
    }
    throw new BadRequestException('No pudimos descargar la imagen.');
  }
}
