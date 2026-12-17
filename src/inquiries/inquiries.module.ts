import { forwardRef, Module } from '@nestjs/common';
import { ExchangeModule } from '../exchange/exchange.module.js';
import { ManagedMailModule } from '../managed-listings/managed-mail.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { InquiriesController } from './inquiries.controller.js';
import { InquiriesService } from './inquiries.service.js';

@Module({
  imports: [ManagedMailModule, NotificationsModule, forwardRef(() => ExchangeModule)],
  controllers: [InquiriesController],
  providers: [InquiriesService],
})
export class InquiriesModule {}
