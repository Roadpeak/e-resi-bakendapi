import { forwardRef, Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { MediaModule } from '../media/media.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AudioGuidesAdminController, AudioGuidesController } from './audio-guides.controller.js';
import { AudioGuidesService } from './audio-guides.service.js';

@Module({
  imports: [forwardRef(() => AdminModule), BillingModule, MediaModule, NotificationsModule],
  controllers: [AudioGuidesAdminController, AudioGuidesController],
  providers: [AudioGuidesService],
})
export class AudioGuidesModule {}
