import { ConfigurationDto, UnitImageDto } from '../security/dto';
import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { logoUpload, UploadConcurrency } from '../security/uploads';
import { UnitImageService } from './unit-image.service';
import { Readable } from 'node:stream';
import type { Response } from 'express';

import { AuthGuard } from '@nestjs/passport';

import { HypertextService } from './hypertext.service';
import {
  SaveTopicLearningDto,
  TopicLearningService,
} from './topic-learning.service';
import type { AuthenticatedRequest } from '../security/access';
import {
  ImportOpenverseImageDto,
  OpenverseImagesService,
  SearchOpenverseImagesDto,
} from './openverse-images.service';
import { RemoteUnitImageService } from './remote-unit-image.service';

@Controller('hypertexts')
export class HypertextController {
  constructor(
    private readonly hypertextService: HypertextService,
    private readonly images: UnitImageService,
    private readonly learning: TopicLearningService,
    private readonly openverse: OpenverseImagesService,
    private readonly remoteImages: RemoteUnitImageService,
  ) {}
  @Get('unit-images/:unitId')
  @UseGuards(OptionalJwtAuthGuard)
  async image(
    @Param('unitId') unitId: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const image = await this.images.read(unitId, req.user?.id);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (image.Body instanceof Readable) {
      const body = image.Body;
      res.on('close', () => body.destroy());
      body.on('error', () => res.destroy());
      body.pipe(res);
    } else res.send(Buffer.from(await image.Body!.transformToByteArray()));
  }
  @Get('unit-images/:unitId/attribution')
  @UseGuards(OptionalJwtAuthGuard)
  imageAttribution(
    @Param('unitId') unitId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.images.readAttribution(unitId, req.user?.id);
  }
  @Get(':id/units/:unitId/image/openverse')
  @UseGuards(AuthGuard('jwt'))
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async searchOnlineImages(
    @Param('id') id: string,
    @Param('unitId') unitId: string,
    @Query() query: SearchOpenverseImagesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.images.assertOwner(id, unitId, req.user.id);
    return this.openverse.search(query.q, req.user.id, unitId);
  }
  @Post(':id/units/:unitId/image/openverse')
  @UseGuards(AuthGuard('jwt'))
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @UseInterceptors(UploadConcurrency)
  async importOnlineImage(
    @Param('id') id: string,
    @Param('unitId') unitId: string,
    @Body() body: ImportOpenverseImageDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const userId = req.user.id;
    await this.images.assertOwner(id, unitId, userId);
    const { url, credit } = this.openverse.resolveSelection(
      body.selection,
      userId,
      unitId,
    );
    const data = await this.remoteImages
      .download(url)
      .catch((error: unknown) => {
        if (error instanceof BadRequestException) throw error;
        throw new ServiceUnavailableException(
          'No pudimos descargar la imagen del proveedor. Inténtalo de nuevo o elige otra.',
        );
      });
    return this.images.store(id, unitId, userId, data, {
      ...credit,
      alt: body.alt.trim() || credit.title.slice(0, 250),
    });
  }
  @Post(':id/units/:unitId/image')
  @UseGuards(AuthGuard('jwt'))
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(UploadConcurrency, FileInterceptor('image', logoUpload))
  uploadImage(
    @Param('id') id: string,
    @Param('unitId') unitId: string,
    @Req() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.images.upload(id, unitId, req.user.id, file);
  }

  @Get('public/:slug')
  async findPublic(@Param('slug') slug: string) {
    return this.hypertextService.findPublicBySlug(slug);
  }

  @Get('public/:slug/topics/:topicId/content')
  publicTopicContent(
    @Param('slug') slug: string,
    @Param('topicId') topicId: string,
  ) {
    return this.learning.readPublic(slug, topicId);
  }

  @Get(':id/topics/:topicId/content')
  @UseGuards(AuthGuard('jwt'))
  topicContent(
    @Param('id') id: string,
    @Param('topicId') topicId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.learning.read(id, topicId, req.user.id);
  }

  @Patch(':id/topics/:topicId/content')
  @UseGuards(AuthGuard('jwt'))
  saveTopicContent(
    @Param('id') id: string,
    @Param('topicId') topicId: string,
    @Body() body: SaveTopicLearningDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.learning.save(id, topicId, req.user.id, body);
  }

  @Post(':id/topics/:topicId/materials/:materialId/reading')
  @UseGuards(AuthGuard('jwt'))
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(UploadConcurrency)
  extractTopicReading(
    @Param('id') id: string,
    @Param('topicId') topicId: string,
    @Param('materialId') materialId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.learning.extract(id, topicId, materialId, req.user.id);
  }

  @Get(':id')
  @UseGuards(AuthGuard('jwt'))
  async findOne(@Param('id') id: string, @Req() req: any) {
    return this.hypertextService.findOne(id, req.user.id);
  }

  @Patch(':id/configuration')
  @UseGuards(AuthGuard('jwt'))
  async updateConfiguration(
    @Param('id') id: string,
    @Body()
    body: ConfigurationDto,
    @Req() req: any,
  ) {
    return this.hypertextService.updateConfiguration(id, body, req.user.id);
  }

  @Patch(':id/units/:unitId/image')
  @UseGuards(AuthGuard('jwt'))
  async updateUnitImage(
    @Param('id') id: string,
    @Param('unitId') unitId: string,
    @Body()
    body: UnitImageDto,
    @Req() req: any,
  ) {
    return this.images.select(id, unitId, req.user.id, body.imageUrl ?? null);
  }

  @Post(':id/publish')
  @UseGuards(AuthGuard('jwt'))
  async publish(@Param('id') id: string, @Req() req: any) {
    return this.hypertextService.publish(id, req.user.id);
  }
}
