import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsString, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { Public } from '../common/decorators/public.decorator.js';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { LANGUAGES, TranslateService } from './translate.service.js';

class TranslateDto {
  @IsIn(Object.keys(LANGUAGES)) lang!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(150) @IsString({ each: true }) @MaxLength(5000, { each: true }) texts!: string[];
}

function ipOf(req: Request) {
  const h = req.headers;
  return String(h['cf-connecting-ip'] ?? '') || String(h['x-forwarded-for'] ?? '').split(',')[0].trim() || req.ip || 'unknown';
}

@ApiTags('translate')
@Controller('translate')
export class TranslateController {
  constructor(private readonly service: TranslateService) {}

  /** Whether translation is working, and the last error if not. */
  @Public()
  @Get('status')
  status() { return this.service.status(); }

  /** The site's text in another language, for anyone reading it. */
  @Public()
  @Post()
  @UseGuards(SupportThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async translate(@Body() dto: TranslateDto, @Req() req: Request) {
    const visitor = createHash('sha256').update(ipOf(req)).digest('hex').slice(0, 24);
    return { texts: await this.service.translate(dto.lang, dto.texts, visitor) };
  }
}
