import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { GuideAskDto } from '../common/dto/guide-ask.dto.js';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { AcceptInviteDto } from './dto/invites.dto.js';
import { InvitesService } from './invites.service.js';
import { InviteMailService } from './invite-mail.service.js';

@ApiTags('Partner invites')
@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService, private readonly mail: InviteMailService) {}

  @Public()
  @Get(':code/preview')
  @ApiOperation({ summary: 'Public: name and logo for a shared invite link\'s preview (does not count an open)' })
  preview(@Param('code') code: string) {
    return this.invites.preview(code);
  }

  @Public()
  @Get(':code')
  @ApiOperation({ summary: 'Public: the personalised welcome for an invite link (records the open)' })
  open(@Param('code') code: string) {
    return this.invites.open(code);
  }

  @Public()
  @Post(':code/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Public: sign up through an invite — verified, approved and signed in at once' })
  accept(
    @Param('code') code: string,
    @Body() dto: AcceptInviteDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.invites.accept(code, dto, res);
  }

  @Public()
  @Post(':code/stop')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public: stop the invitation emails to this address (the link at the bottom of each one)' })
  stop(@Param('code') code: string) {
    return this.mail.stop(code);
  }

  @Public()
  @Post(':code/ask')
  @HttpCode(200)
  @UseGuards(SupportThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public: the invite page guide answers a question' })
  ask(@Param('code') code: string, @Body() dto: GuideAskDto) {
    return this.invites.ask(code, dto.question, dto.lang ?? 'en', dto.history ?? []);
  }
}
