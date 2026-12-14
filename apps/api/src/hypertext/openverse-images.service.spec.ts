import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpenverseImagesService } from './openverse-images.service';

const image = {
  id: 'f9812900-83f8-49a6-9d86-f2185f64e142',
  url: 'https://images.example.org/forest.jpg',
  foreign_landing_url: 'https://example.org/forest',
  creator: 'Autora de prueba',
  creator_url: 'https://example.org/autor',
  license: 'by',
  license_url: 'https://creativecommons.org/licenses/by/2.0/',
  source: 'demo',
  title: 'Bosque',
};

describe('Openverse image search and selection', () => {
  const service = new OpenverseImagesService(
    new ConfigService({ JWT_SECRET: 'test-secret-for-image-selection' }),
  );
  afterEach(() => jest.restoreAllMocks());

  it('limits the result licenses, prioritizes public-domain options, and signs the attribution and URL', async () => {
    const request = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        Response.json({
          results: [
            image,
            {
              ...image,
              id: 'f9812900-83f8-49a6-9d86-f2185f64e143',
              license: 'cc0',
            },
            {
              ...image,
              id: 'f9812900-83f8-49a6-9d86-f2185f64e144',
              license: 'by-nc',
            },
            {
              ...image,
              id: 'f9812900-83f8-49a6-9d86-f2185f64e145',
              url: 'https://127.0.0.1/image.png',
            },
            {
              ...image,
              id: 'f9812900-83f8-49a6-9d86-f2185f64e146',
              filesize: 3 * 1024 * 1024,
            },
          ],
        }),
      );
    const results = await service.search(' bosque ', 'owner', 'unit');
    const query = request.mock.calls[0][0] as URL;
    expect(query.origin).toBe('https://api.openverse.org');
    expect(query.searchParams.get('q')).toBe('bosque');
    expect(query.searchParams.get('license')).toBe('cc0,pdm,by');
    expect(query.searchParams.get('page_size')).toBe('20');
    expect(results.map((item) => item.credit.license)).toEqual(['cc0', 'by']);
    expect(results[1].credit).toMatchObject({
      creator: image.creator,
      sourceUrl: image.foreign_landing_url,
    });

    const selection = results[1].selection;
    expect(service.resolveSelection(selection, 'owner', 'unit').url).toBe(
      image.url,
    );
    expect(() =>
      service.resolveSelection(selection, 'another-owner', 'unit'),
    ).toThrow(BadRequestException);
    expect(() =>
      service.resolveSelection(selection, 'owner', 'another-unit'),
    ).toThrow(BadRequestException);
    expect(() =>
      service.resolveSelection(`A${selection.slice(1)}`, 'owner', 'unit'),
    ).toThrow(BadRequestException);
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 21 * 60_000);
    expect(() => service.resolveSelection(selection, 'owner', 'unit')).toThrow(
      BadRequestException,
    );
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('handles an empty search, an unavailable provider and a short query', async () => {
    const request = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ results: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(service.search('paisaje', 'owner', 'unit')).resolves.toEqual(
      [],
    );
    await expect(
      service.search('bosque', 'owner', 'unit'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.search(' ', 'owner', 'unit')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(request).toHaveBeenCalledTimes(2);
  });
});
