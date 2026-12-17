import { forwardRef, Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ExchangeAdminController, ExchangeAgentController, ExchangeApiController, ExchangeDeveloperController, ExchangePartnerController } from './exchange.controller.js';
import { ExchangeService } from './exchange.service.js';

@Module({
  imports: [forwardRef(() => AdminModule), BillingModule, NotificationsModule],
  controllers: [ExchangeDeveloperController, ExchangeAgentController, ExchangePartnerController, ExchangeApiController, ExchangeAdminController],
  providers: [ExchangeService],
  exports: [ExchangeService],
})
export class ExchangeModule {}
