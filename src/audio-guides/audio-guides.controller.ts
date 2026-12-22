import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { AuditService } from '../admin/audit.service.js';
import { AudioGuidesService } from './audio-guides.service.js';

class EnabledDto { @IsBoolean() enabled!: boolean; }
class FreeDto { @IsBoolean() free!: boolean; }
class GrantDto { @IsBoolean() on!: boolean; }
class EventDto {
  @IsIn(['play', 'finish', 'action']) type!: 'play' | 'finish' | 'action';
  @IsOptional() @IsString() @MaxLength(80) action?: string;
}

class TurnDto { @IsString() @MaxLength(600) q!: string; @IsString() @MaxLength(1200) a!: string; }
class TourAskDto {
  @IsString() @IsNotEmpty() @MaxLength(400) question!: string;
  @IsOptional() @IsString() @MaxLength(60) twinId?: string;
  @IsOptional() @IsString() @MaxLength(60) stopId?: string;
  @IsOptional() @IsString() @MaxLength(60) visitor?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => TurnDto) history?: TurnDto[];
}
class RoomDto { @IsObject() guide!: Record<string, unknown>; }

type Viewer = { id: string; role: UserRole };

@ApiTags('Audio guide')
@Controller('audio-guides')
export class AudioGuidesController {
  constructor(private readonly guides: AudioGuidesService) {}

  // ── Public ──

  @Public()
  @Get(':slug')
  @ApiOperation({ summary: 'Public: the audio guide for a listing, when its owner has one on' })
  get(@Param('slug') slug: string) { return this.guides.publicGuide(slug); }

  @Public()
  @Get(':slug/tour')
  @ApiOperation({ summary: 'Public: what the guide says inside the 3D and VR tours' })
  tour(@Param('slug') slug: string) { return this.guides.publicTour(slug); }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':slug/ask')
  @ApiOperation({ summary: 'Public: a question asked in a room of the tour' })
  ask(@Param('slug') slug: string, @Body() dto: TourAskDto) { return this.guides.ask(slug, dto); }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post(':slug/event')
  event(@Param('slug') slug: string, @Body() dto: EventDto) { return this.guides.record(slug, dto.type, dto.action); }

  // ── Owner (developer, listing agent, admin) ──

  @Get(':slug/manage')
  @ApiBearerAuth()
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  manage(@Param('slug') slug: string, @CurrentUser() user: Viewer) { return this.guides.manage(slug, user); }

  @Post(':slug/unlock')
  @ApiBearerAuth()
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  unlock(@Param('slug') slug: string, @CurrentUser() user: Viewer) { return this.guides.unlock(slug, user); }

  @Patch(':slug')
  @ApiBearerAuth()
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  setEnabled(@Param('slug') slug: string, @Body() dto: EnabledDto, @CurrentUser() user: Viewer) { return this.guides.setEnabled(slug, user, dto.enabled); }

  @Patch(':slug/rooms/:waypointId')
  @ApiBearerAuth()
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  saveRoom(@Param('slug') slug: string, @Param('waypointId') waypointId: string, @Body() dto: RoomDto, @CurrentUser() user: Viewer) {
    return this.guides.saveRoom(slug, user, waypointId, dto.guide);
  }

  @Post(':slug/rebuild')
  @ApiBearerAuth()
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  rebuild(@Param('slug') slug: string, @CurrentUser() user: Viewer) { return this.guides.rebuildNow(slug, user); }
}

@ApiTags('Admin — audio guide')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/audio-guides')
export class AudioGuidesAdminController {
  constructor(private readonly guides: AudioGuidesService, private readonly audit: AuditService) {}

  @Get()
  overview() { return this.guides.adminOverview(); }

  @Get('owners')
  owners(@Query('q') q?: string) { return this.guides.adminOwners((q ?? '').trim()); }

  @Patch('owners/:userId')
  async setFree(@Param('userId') userId: string, @Body() dto: FreeDto, @CurrentUser() admin: { id: string }) {
    const r = await this.guides.adminSetFree(userId, dto.free);
    await this.audit.record({ actorId: admin.id, action: dto.free ? 'audio_guide.free_on' : 'audio_guide.free_off', targetType: 'User', targetId: userId }).catch(() => undefined);
    return r;
  }

  @Patch('listings/:slug')
  async grant(@Param('slug') slug: string, @Body() dto: GrantDto, @CurrentUser() admin: { id: string }) {
    const r = await this.guides.adminGrant(slug, dto.on);
    await this.audit.record({ actorId: admin.id, action: dto.on ? 'audio_guide.granted' : 'audio_guide.revoked', targetType: 'Property', targetId: slug }).catch(() => undefined);
    return r;
  }

  @Post('listings/:slug/rebuild')
  rebuild(@Param('slug') slug: string) { return this.guides.adminRebuild(slug); }
}
