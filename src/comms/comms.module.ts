import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { AdminModule } from '../admin/admin.module.js';
import { CommsController, CommsPublicController } from './comms.controller.js';
import { CommsService } from './comms.service.js';

@Module({
  imports: [MailModule, AdminModule],
  controllers: [CommsController, CommsPublicController],
  providers: [CommsService],
})
export class CommsModule {}
