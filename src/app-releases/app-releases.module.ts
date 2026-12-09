import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { AdminAppReleasesController, AppReleasesController } from './app-releases.controller.js';

@Module({
  imports: [MediaModule],
  controllers: [AppReleasesController, AdminAppReleasesController],
})
export class AppReleasesModule {}
