import { Module } from '@nestjs/common';
import { InviteAssistantService } from './invite-assistant.service.js';
import { InviteMailService } from './invite-mail.service.js';

/** Invite emails and the invite page's market numbers, shared with the automatic sender. */
@Module({
  providers: [InviteMailService, InviteAssistantService],
  exports: [InviteMailService, InviteAssistantService],
})
export class InviteMailModule {}
