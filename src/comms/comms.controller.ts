import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CommsService, type Audience } from './comms.service.js';

class PartsDto {
  @IsString() @MaxLength(200) subject!: string;
  @IsOptional() @IsString() @MaxLength(200) preheader?: string;
  @IsString() @MaxLength(200) heading!: string;
  @IsString() @MaxLength(20_000) body!: string;
  @IsOptional() @IsString() @MaxLength(60) ctaLabel?: string;
  @IsOptional() @IsString() @MaxLength(1000) ctaUrl?: string;
  @IsOptional() @IsString() @MaxLength(1000) imageUrl?: string;
  @IsIn(['MARKETING', 'NOTICE']) kind!: string;
}
class TemplateDto extends PartsDto {
  @IsString() @MaxLength(100) name!: string;
  @IsString() @MaxLength(60) purpose!: string;
}
class CampaignDto extends PartsDto {
  @IsOptional() @IsString() @MaxLength(120) name!: string;
  @IsOptional() @IsString() templateId?: string;
  @IsObject() audience!: Audience;
}
class TestDto extends CampaignDto { @IsString() to!: string }
class SendDto { @IsOptional() @IsString() scheduledAt?: string }
class ContactRow {
  @IsString() email!: string;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}
class ImportDto {
  @IsArray() @ArrayMaxSize(5000) @ValidateNested({ each: true }) @Type(() => ContactRow) rows!: ContactRow[];
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsString() @MaxLength(60) source?: string;
}
class ContactDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(100) company?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}
class CountDto { @IsObject() audience!: Audience; @IsIn(['MARKETING', 'NOTICE']) kind!: string }

type Actor = { id: string; firstName?: string; lastName?: string };

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/comms')
export class CommsController {
  constructor(private readonly comms: CommsService) {}

  @Get('templates') templates() { return this.comms.templates(); }
  @Post('templates') createTemplate(@CurrentUser() u: Actor, @Body() dto: TemplateDto) { return this.comms.saveTemplate(u, null, dto); }
  @Patch('templates/:id') updateTemplate(@CurrentUser() u: Actor, @Param('id') id: string, @Body() dto: TemplateDto) { return this.comms.saveTemplate(u, id, dto); }
  @Post('templates/:id/reset') resetTemplate(@Param('id') id: string) { return this.comms.resetTemplate(id); }
  @Delete('templates/:id') deleteTemplate(@Param('id') id: string) { return this.comms.deleteTemplate(id); }

  @Get('contacts') contacts(@Query('q') q?: string, @Query('tag') tag?: string, @Query('page') page?: string) { return this.comms.contacts(q, tag, Math.max(1, Number(page) || 1)); }
  @Post('contacts/import') importContacts(@Body() dto: ImportDto) { return this.comms.importContacts(dto.rows, dto.tags ?? [], dto.source); }
  @Patch('contacts/:id') updateContact(@Param('id') id: string, @Body() dto: ContactDto) { return this.comms.updateContact(id, dto); }
  @Delete('contacts/:id') deleteContact(@Param('id') id: string) { return this.comms.deleteContact(id); }

  @Get('unsubscribed') suppressed() { return this.comms.suppressed(); }
  @Post('unsubscribed/remove') unsuppress(@Body('email') email: string) { return this.comms.unsuppress(email); }

  @Post('count') @ApiOperation({ summary: 'Admin: how many people an audience reaches' })
  count(@Body() dto: CountDto) { return this.comms.count(dto.audience, dto.kind); }

  @Get('campaigns') campaigns() { return this.comms.campaigns(); }
  @Get('campaigns/:id') campaign(@Param('id') id: string) { return this.comms.campaign(id); }
  @Post('campaigns') create(@CurrentUser() u: Actor, @Body() dto: CampaignDto) { return this.comms.saveDraft(u, null, dto); }
  @Patch('campaigns/:id') update(@CurrentUser() u: Actor, @Param('id') id: string, @Body() dto: CampaignDto) { return this.comms.saveDraft(u, id, dto); }
  @Post('campaigns/:id/send') send(@CurrentUser() u: Actor, @Param('id') id: string, @Body() dto: SendDto) { return this.comms.send(u, id, dto.scheduledAt); }
  @Post('campaigns/:id/cancel') cancel(@Param('id') id: string) { return this.comms.cancel(id); }
  @Delete('campaigns/:id') remove(@Param('id') id: string) { return this.comms.remove(id); }
  @Post('preview') preview(@Body() dto: PartsDto) { return this.comms.preview(dto); }
  @Post('test') test(@Body() dto: TestDto) { return this.comms.test(dto, dto.to); }
}

const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/** What readers' email apps reach: the open pixel, link clicks, unsubscribing. */
@ApiTags('Comms')
@Controller('comms')
export class CommsPublicController {
  constructor(private readonly comms: CommsService) {}

  @Public() @Get('o/:rid')
  async open(@Param('rid') rid: string, @Query('s') s: string, @Res() res: Response) {
    await this.comms.opened(rid, s).catch(() => undefined);
    res.set({ 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, max-age=0' }).send(PIXEL);
  }

  @Public() @Get('c/:rid')
  async click(@Param('rid') rid: string, @Query('s') s: string, @Query('u') u: string, @Res() res: Response) {
    const to = await this.comms.clicked(rid, s, u).catch(() => null);
    res.redirect(302, to ?? 'https://e-resi.com');
  }

  /** One-click unsubscribe from the mail app's own button. */
  @Public() @Post('u/:rid')
  oneClick(@Param('rid') rid: string, @Query('s') s: string) { return this.comms.unsubscribe(rid, s); }

  @Public() @Post('unsubscribe')
  unsubscribe(@Body('r') r: string, @Body('s') s: string) { return this.comms.unsubscribe(r, s); }
}
