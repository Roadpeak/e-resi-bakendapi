import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { AdminAppReleasesController, AppReleasesController } from './app-releases.controller.js';

@Module({
  imports: [MediaModule],
  controllers: [AppReleasesController, AdminAppReleasesController],
  providers: [SupportThrottlerGuard],
})
export class AppReleasesModule {}
