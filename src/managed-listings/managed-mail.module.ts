import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ManagedMailService } from './managed-mail.service.js';

/**
 * Owner emails, apart from the rest of managed listings so enquiries,
 * bookings, chat and analytics can report interest without pulling in
 * billing and auth.
 */
@Module({
  imports: [NotificationsModule],
  providers: [ManagedMailService],
  exports: [ManagedMailService],
})
export class ManagedMailModule {}
