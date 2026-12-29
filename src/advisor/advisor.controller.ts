import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard.js';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { AdvisorService } from './advisor.service.js';

class AskDto {
  @IsString() @MinLength(1) @MaxLength(2000) message!: string;
  @IsOptional() @IsString() @MaxLength(40) conversationId?: string;
  @IsOptional() @IsString() @MaxLength(64) secret?: string;
  @IsOptional() @IsString() @MaxLength(200) page?: string;
  @IsOptional() @IsString() @Matches(/^(home|rental|reel):[A-Za-z0-9_-]{1,160}$/) about?: string;
  /** The reels visitor id, so what they ask about a reel shapes their feed when signed out. */
  @IsOptional() @IsString() @MaxLength(64) visitorId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(4) @Matches(/^(home|rental):[A-Za-z0-9_-]{1,160}$/, { each: true }) compare?: string[];
}
class GuideDto { @IsString() @MinLength(200) @MaxLength(200_000) body!: string }
class BudgetDto { @IsNumber() @Min(1) @Max(100_000) budgetUsd!: number }
class ModeDto { @IsIn(['auto', 'ai', 'basic']) mode!: 'auto' | 'ai' | 'basic' }
class AnswerDto {
  @IsString() @MinLength(3) @MaxLength(300) question!: string;
  @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(80, { each: true }) keywords!: string[];
  @IsString() @MinLength(3) @MaxLength(8000) answer!: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}
class DismissDto { @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) ids!: string[] }
class TitleDto { @IsString() @MinLength(1) @MaxLength(80) title!: string; @IsOptional() @IsString() @MaxLength(64) secret?: string }
class SecretDto { @IsOptional() @IsString() @MaxLength(64) secret?: string }
class TryDto { @IsString() @MinLength(1) @MaxLength(500) question!: string }

type Actor = { id: string; firstName?: string } | null | undefined;

/** The real visitor address behind Cloudflare and nginx. */
function ipOf(req: Request) {
  const h = req.headers;
  return String(h['cf-connecting-ip'] ?? '') || String(h['x-forwarded-for'] ?? '').split(',')[0].trim() || req.ip || 'unknown';
}

@ApiTags('Advisor')
@Controller('advisor')
export class AdvisorController {
  constructor(private readonly advisor: AdvisorService) {}

  /** A typed reels search ("2 bed in Kilimani under 15M with a pool") as filters. No AI, no history. */
  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('parse')
  parse(@Query('q') q = '') { return this.advisor.parse(String(q).slice(0, 300)); }

  @Public() @Get('status')
  status() { return this.advisor.status(); }

  /** Streams the answer as server-sent events: meta, status, text, reset, done, error. */
  @Public()
  @UseGuards(SupportThrottlerGuard, OptionalJwtGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('chat')
  async chat(@Body() dto: AskDto, @CurrentUser() user: Actor, @Req() req: Request, @Res() res: Response) {
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableEnded) abort.abort(); });
    const emit = (e: Record<string, unknown>) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(e)}\n\n`); };
    // Keeps nginx and Cloudflare from closing a quiet connection while the model thinks or searches.
    const ping = setInterval(() => { if (!res.writableEnded) res.write(': ping\n\n'); }, 15_000);
    try {
      await this.advisor.ask({ userId: user?.id ?? null, firstName: user?.firstName ?? null, ip: ipOf(req) }, dto, emit, abort.signal);
    } catch (e) {
      const status = (e as { status?: number }).status;
      emit({ type: 'error', code: status === 403 || status === 404 ? 'gone' : 'failed', message: status === 403 || status === 404 ? 'That conversation isn’t available. Start a new one.' : (e as Error).message || 'Something went wrong.' });
    } finally {
      clearInterval(ping);
    }
    res.end();
  }

  @Public() @UseGuards(OptionalJwtGuard)
  @Get('conversations/:id')
  get(@Param('id') id: string, @Query('secret') secret: string | undefined, @CurrentUser() user: Actor, @Req() req: Request) {
    return this.advisor.transcript(id, { userId: user?.id ?? null, ip: ipOf(req) }, secret);
  }

  @Public() @UseGuards(OptionalJwtGuard)
  @Patch('conversations/:id')
  rename(@Param('id') id: string, @Body() dto: TitleDto, @CurrentUser() user: Actor, @Req() req: Request) {
    return this.advisor.rename(id, { userId: user?.id ?? null, ip: ipOf(req) }, dto.title, dto.secret);
  }

  /** Removes a chat from the person's history (POST so a secret can travel in the body). */
  @Public() @UseGuards(OptionalJwtGuard)
  @Post('conversations/:id/forget')
  forget(@Param('id') id: string, @Body() dto: SecretDto, @CurrentUser() user: Actor, @Req() req: Request) {
    return this.advisor.forget(id, { userId: user?.id ?? null, ip: ipOf(req) }, dto.secret);
  }

  @ApiBearerAuth() @Get('mine')
  mine(@CurrentUser() user: { id: string }) { return this.advisor.mine(user.id); }
}

/** Admin → Advisor. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/advisor')
export class AdminAdvisorController {
  constructor(private readonly advisor: AdvisorService) {}

  @Get('overview') overview() { return this.advisor.overview(); }
  @Get('conversations') list(@Query('page') page?: string, @Query('q') q?: string) { return this.advisor.conversations(Math.max(1, Number(page) || 1), q || undefined); }
  @Get('conversations/:id') one(@Param('id') id: string) { return this.advisor.conversationForAdmin(id); }
  @Get('guide') guide() { return this.advisor.guide(); }
  @Put('guide') saveGuide(@Body() dto: GuideDto, @CurrentUser() user: { id: string }) { return this.advisor.saveGuide(dto.body, user.id); }
  @Delete('guide') resetGuide() { return this.advisor.resetGuide(); }
  @Patch('budget') budget(@Body() dto: BudgetDto) { return this.advisor.setBudget(dto.budgetUsd); }
  @Patch('mode') mode(@Body() dto: ModeDto) { return this.advisor.setMode(dto.mode); }
  @Get('answers') answers() { return this.advisor.answers(); }
  @Post('answers') addAnswer(@Body() dto: AnswerDto) { return this.advisor.saveAnswer(null, dto); }
  @Patch('answers/:id') saveAnswer(@Param('id') id: string, @Body() dto: AnswerDto) { return this.advisor.saveAnswer(id, dto); }
  @Delete('answers/:id') deleteAnswer(@Param('id') id: string) { return this.advisor.deleteAnswer(id); }
  @Post('answers/:id/reset') resetAnswer(@Param('id') id: string) { return this.advisor.resetAnswer(id); }
  @Get('unanswered') unanswered() { return this.advisor.unanswered(); }
  @Post('unanswered/dismiss') dismiss(@Body() dto: DismissDto) { return this.advisor.dismissUnanswered(dto.ids); }
  @Post('try') tryIt(@Body() dto: TryDto) { return this.advisor.tryBasic(dto.question); }
}
