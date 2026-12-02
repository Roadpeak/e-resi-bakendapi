import { Module } from '@nestjs/common';
import { ManagedMailModule } from '../managed-listings/managed-mail.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { InquiriesController } from './inquiries.controller.js';
import { InquiriesService } from './inquiries.service.js';

@Module({
  imports: [ManagedMailModule, NotificationsModule],
  controllers: [InquiriesController],
  providers: [InquiriesService],
})
export class InquiriesModule {}
