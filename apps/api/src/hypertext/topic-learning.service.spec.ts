import { ServiceUnavailableException } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { PdfHypertextExtractor } from '../material/extractor/pdf-hypertext.extractor';
import type { PrismaService } from '../prisma/prisma.service';
import type { R2Service } from '../storage/r2.service';
import { TopicLearningService } from './topic-learning.service';

describe('PDF download for editable readings', () => {
  afterEach(() => jest.restoreAllMocks());

  it('cancels a stalled file stream before calling the PDF extractor', async () => {
    const controller = new AbortController();
    jest.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const stream = new Readable({ read: () => controller.abort() });
    const getFile = jest.fn().mockResolvedValue({ Body: stream });
    const extract = jest.fn();
    const service = new TopicLearningService(
      {
        material: {
          findFirst: jest.fn().mockResolvedValue({ type: 'PDF', url: 'owned.pdf' }),
        },
      } as unknown as PrismaService,
      { getFile } as unknown as R2Service,
      { extract } as unknown as PdfHypertextExtractor,
    );

    await expect(service.extract('hypertext', 'topic', 'material', 'owner'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(getFile).toHaveBeenCalledWith('owned.pdf', undefined, controller.signal);
    expect(stream.destroyed).toBe(true);
    expect(extract).not.toHaveBeenCalled();
  });
});
