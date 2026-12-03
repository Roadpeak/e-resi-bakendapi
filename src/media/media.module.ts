import { Module } from '@nestjs/common';
import { FilmService } from './film.service.js';
import { JobsService } from './jobs.service.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';
import { ModelOptimiserService } from './model-optimiser.service.js';
import { StorageService } from './storage.service.js';

@Module({
  controllers: [MediaController],
  providers: [MediaService, StorageService, JobsService, ModelOptimiserService, FilmService],
  exports: [StorageService, JobsService, ModelOptimiserService, FilmService],
})
export class MediaModule {}
