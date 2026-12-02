import { Module } from '@nestjs/common';
import { ManagedMailModule } from '../managed-listings/managed-mail.module.js';
import { AgentsModule } from '../agents/agents.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';

@Module({
  // AgentsModule for DealsService: capturing an interested viewer as a lead
  // opens a Deal when the capturing side is an agent, under the same rules
  // the deals page applies.
  imports: [ManagedMailModule, AgentsModule, NotificationsModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
