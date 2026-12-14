import { Resolver } from 'node:dns/promises';
import * as https from 'node:https';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import { BadRequestException } from '@nestjs/common';
import {
  maxUnitImageBytes,
  RemoteUnitImageService,
} from './remote-unit-image.service';

jest.mock('node:https', () => ({ get: jest.fn() }));

const get = jest.mocked(https.get);

function reply(
  status: number,
  headers: IncomingMessage['headers'],
  ...chunks: Buffer[]
) {
  return (
    _url: unknown,
    _options: unknown,
    callback: (message: IncomingMessage) => void,
  ) => {
    const stream = Object.assign(Readable.from(chunks), {
      statusCode: status,
      headers,
    });
    callback(stream as IncomingMessage);
    return new EventEmitter() as ReturnType<typeof https.get>;
  };
}

describe('Remote image download', () => {
  const service = new RemoteUnitImageService();
  afterEach(() => {
    get.mockReset();
    jest.restoreAllMocks();
  });

  it.each([
    'http://images.example.org/photo.jpg',
    'https://127.0.0.1/photo.jpg',
    'https://[::1]/photo.jpg',
    'https://images.example.org:8443/photo.jpg',
    'https://user@images.example.org/photo.jpg',
  ])(
    'rejects a non-public HTTPS origin before reaching DNS or the network',
    async (url) => {
      const dns = jest.spyOn(Resolver.prototype, 'resolve4');
      await expect(service.download(url)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(dns).not.toHaveBeenCalled();
      expect(get).not.toHaveBeenCalled();
    },
  );

  it('rejects mixed DNS responses and revalidates a redirect before connecting to it', async () => {
    const dns = jest
      .spyOn(Resolver.prototype, 'resolve4')
      .mockResolvedValueOnce(['93.184.215.14', '192.168.1.20']);
    await expect(
      service.download('https://images.example.org/a'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(get).not.toHaveBeenCalled();

    dns
      .mockResolvedValueOnce(['93.184.215.14'])
      .mockResolvedValueOnce(['169.254.169.254']);
    get.mockImplementationOnce(
      reply(302, {
        location: 'https://other.example.org/b',
      }) as typeof https.get,
    );
    await expect(
      service.download('https://images.example.org/a'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('pins the connection to the verified IPv4 address and enforces MIME and size limits', async () => {
    jest
      .spyOn(Resolver.prototype, 'resolve4')
      .mockResolvedValue(['93.184.215.14']);
    get.mockImplementationOnce(
      reply(
        200,
        { 'content-type': 'image/png' },
        Buffer.from('image bytes'),
      ) as typeof https.get,
    );
    await expect(
      service.download('https://images.example.org/photo.png'),
    ).resolves.toEqual(Buffer.from('image bytes'));
    const options = get.mock.calls[0][1] as https.RequestOptions;
    const connected = jest.fn();
    options.lookup?.(
      'images.example.org',
      { family: 4, all: false },
      connected,
    );
    expect(connected).toHaveBeenCalledWith(null, '93.184.215.14', 4);

    get.mockImplementationOnce(
      reply(200, { 'content-type': 'text/html' }) as typeof https.get,
    );
    await expect(
      service.download('https://images.example.org/a'),
    ).rejects.toBeInstanceOf(BadRequestException);
    get.mockImplementationOnce(
      reply(200, {
        'content-length': String(maxUnitImageBytes + 1),
      }) as typeof https.get,
    );
    await expect(
      service.download('https://images.example.org/a'),
    ).rejects.toBeInstanceOf(BadRequestException);
    get.mockImplementationOnce(
      reply(
        200,
        {},
        Buffer.alloc(maxUnitImageBytes),
        Buffer.from('a'),
      ) as typeof https.get,
    );
    await expect(
      service.download('https://images.example.org/a'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
