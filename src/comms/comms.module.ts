import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { AdminModule } from '../admin/admin.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ManagedMailModule } from '../managed-listings/managed-mail.module.js';
import { InviteMailModule } from '../invites/invite-mail.module.js';
import { CommsController, CommsPublicController } from './comms.controller.js';
import { CommsService } from './comms.service.js';
import { AutomationsController } from './automations.controller.js';
import { AutomationsService } from './automations.service.js';

@Module({
  imports: [MailModule, AdminModule, ManagedMailModule, InviteMailModule, NotificationsModule],
  controllers: [AutomationsController, CommsController, CommsPublicController],
  providers: [CommsService, AutomationsService],
})
export class CommsModule {}
