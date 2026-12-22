import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { LANGUAGES } from '../translate/translate.service.js';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { AuditService } from '../admin/audit.service.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import {
  ClaimSignupDto, ListManagedDto, SendOwnerEmailDto, TransferDto, UpdateManagedContactDto,
} from './dto/managed-listings.dto.js';
import { ManagedListingsService } from './managed-listings.service.js';

/** Creating one is POST /properties or /rent-listings as an admin, with `managedContact`. */
@ApiTags('Admin · Managed listings')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/listings')
export class ManagedListingsAdminController {
  constructor(
    private readonly service: ManagedListingsService,
    private readonly audit: AuditService,
  ) {}

  private log(actorId: string, action: string, id: string, summary: string) {
    return this.audit.record({ actorId, action, targetType: 'ManagedListing', targetId: id, summary });
  }

  @Get()
  @ApiOperation({ summary: 'Admin: listings e-resi runs, and those handed over' })
  list(@Query() query: ListManagedDto) {
    return this.service.list(query);
  }

  @Get('developers')
  @ApiOperation({ summary: 'Admin: developer accounts a listing can be handed to' })
  developers(@Query('q') q?: string) {
    return this.service.searchDevelopers(typeof q === 'string' ? q : '');
  }

  @Get('for')
  @ApiOperation({ summary: 'Admin: the managed record for a development or rental slug' })
  findFor(@Query('property') propertySlug?: string, @Query('rental') rentSlug?: string) {
    return this.service.findFor({ propertySlug, rentSlug });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Admin: one managed listing with leads and owner emails' })
  get(@Param('id') id: string) {
    return this.service.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Admin: edit the developer or landlord details' })
  async update(@Param('id') id: string, @Body() dto: UpdateManagedContactDto, @CurrentUser() actor: { id: string }) {
    const r = await this.service.update(id, dto);
    await this.log(actor.id, 'managed-listing.contact', id, `${r.name}: contact details updated`);
    return r;
  }

  @Post(':id/publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin: put it live and email the owner' })
  async publish(@Param('id') id: string, @CurrentUser() actor: { id: string }) {
    const r = await this.service.publish(id);
    await this.log(actor.id, 'managed-listing.publish', id, `${r.name} published for ${r.ownerName}`);
    return r;
  }

  @Post(':id/email')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin: send the listed or performance email now' })
  async email(@Param('id') id: string, @Body() dto: SendOwnerEmailDto, @CurrentUser() actor: { id: string }) {
    const r = await this.service.sendEmail(id, dto.kind);
    await this.log(actor.id, 'managed-listing.email', id, `${r.name}: ${dto.kind.toLowerCase()} email sent`);
    return r;
  }

  @Post(':id/transfer')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin: hand it to a developer account; its fees become theirs' })
  async transfer(@Param('id') id: string, @Body() dto: TransferDto, @CurrentUser() actor: { id: string }) {
    const r = await this.service.transfer(id, dto);
    await this.log(actor.id, 'managed-listing.transfer', id, `${r.name} handed over to ${r.handedOverTo}`);
    return r;
  }
}

class ClaimTurnDto {
  @IsString() @MaxLength(600) q!: string;
  @IsString() @MaxLength(1500) a!: string;
}
class ClaimAskDto {
  @IsString() @MinLength(1) @MaxLength(600) question!: string;
  @IsOptional() @IsIn(['en', ...Object.keys(LANGUAGES)]) lang?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => ClaimTurnDto) history?: ClaimTurnDto[];
}

@ApiTags('Listing claims')
@Controller('claims')
export class ClaimsController {
  constructor(private readonly service: ManagedListingsService) {}

  @Public()
  @Get(':code')
  @ApiOperation({ summary: 'Public: the listing behind a claim link (records the open)' })
  open(@Param('code') code: string, @Query('preview') preview?: string) {
    return this.service.open(code, preview !== '1');
  }

  @Public()
  @Post(':code/signup')
  @HttpCode(200)
  @ApiOperation({ summary: 'Public: create a developer account and take the listing over' })
  signup(@Param('code') code: string, @Body() dto: ClaimSignupDto, @Res({ passthrough: true }) res: Response) {
    return this.service.signup(code, dto, res);
  }

  @Post(':code/accept')
  @HttpCode(200)
  @Roles(UserRole.DEVELOPER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer: take the listing into the signed-in account' })
  accept(@Param('code') code: string, @CurrentUser() user: { id: string; role: UserRole; staff?: unknown }) {
    return this.service.claim(code, user);
  }

  @Public()
  @Post(':code/ask')
  @HttpCode(200)
  @UseGuards(SupportThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public: the claim page guide answers an owner question' })
  ask(@Param('code') code: string, @Body() dto: ClaimAskDto) {
    return this.service.ask(code, dto.question, dto.lang ?? 'en', dto.history ?? []);
  }

  @Public()
  @Post(':code/unsubscribe')
  @HttpCode(200)
  @ApiOperation({ summary: 'Public: stop owner emails' })
  unsubscribe(@Param('code') code: string) {
    return this.service.unsubscribe(code);
  }
}
