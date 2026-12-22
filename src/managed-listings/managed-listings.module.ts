import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ClaimsController, ManagedListingsAdminController } from './managed-listings.controller.js';
import { ManagedListingsService } from './managed-listings.service.js';
import { ClaimAssistantService } from './claim-assistant.service.js';
import { ManagedMailModule } from './managed-mail.module.js';

@Module({
  imports: [AdminModule, AuthModule, BillingModule, NotificationsModule, ManagedMailModule],
  controllers: [ManagedListingsAdminController, ClaimsController],
  providers: [ManagedListingsService, ClaimAssistantService],
})
export class ManagedListingsModule {}
