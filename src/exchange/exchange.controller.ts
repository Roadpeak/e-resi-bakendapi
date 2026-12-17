import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { ExchangeService } from './exchange.service.js';

class CampaignDto {
  @IsIn(['LEAD', 'SALES']) kind!: 'LEAD' | 'SALES';
  @IsString() @MinLength(3) @MaxLength(120) name!: string;
  @IsString() propertyId!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) unitTypeIds?: string[];
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsBoolean() openToAll?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) allowedPartnerIds?: string[];
  @IsOptional() @Type(() => Number) @IsNumber() @Min(500) @Max(100_000_000) budget?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(10) @Max(1_000_000) costPerLead?: number;
  @IsOptional() @IsObject() leadRequirements?: Record<string, unknown>;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) askingPrice?: number;
  @IsOptional() @IsIn(['FIXED', 'PERCENT']) commissionType?: 'FIXED' | 'PERCENT';
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) commission?: number;
  @IsOptional() @IsString() @MaxLength(4000) conditions?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) inventory?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(7) @Max(730) protectionDays?: number;
}
class CampaignUpdateDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsBoolean() openToAll?: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) allowedPartnerIds?: string[];
  @IsOptional() @IsString() @MaxLength(4000) conditions?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) inventory?: number;
  @IsOptional() @IsObject() leadRequirements?: Record<string, unknown>;
}
class StatusDto { @IsIn(['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']) status!: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED' }
class ReasonDto { @IsString() @MinLength(5) @MaxLength(500) reason!: string }
class DecideDto { @IsBoolean() approve!: boolean; @IsOptional() @IsString() @MaxLength(500) reason?: string }
class StepDto { @IsIn(['CONTACTED', 'VIEWING', 'NEGOTIATION', 'RESERVED', 'PAYMENT', 'LOST']) status!: 'CONTACTED'; @IsOptional() @IsString() @MaxLength(500) note?: string }
class SaleDto {
  @IsString() @MinLength(1) @MaxLength(80) unitRef!: string;
  @Type(() => Number) @IsNumber() @Min(1) saleAmount!: number;
  @IsOptional() @IsString() @MaxLength(120) buyerRef?: string;
  @IsOptional() @IsString() @MaxLength(500) evidence?: string;
}
class JoinDto { @IsBoolean() accept!: boolean }
class LeadDto {
  @IsString() campaignId!: string;
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @MinLength(7) @MaxLength(30) phone!: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(2000) message?: string;
  @IsBoolean() consent!: boolean;
  @IsOptional() @IsString() @MaxLength(80) budget?: string;
  @IsOptional() @IsString() @MaxLength(80) timeline?: string;
  @IsOptional() @IsString() @MaxLength(80) location?: string;
  @IsOptional() @IsString() @MaxLength(40) intention?: string;
  @IsOptional() @IsString() @MaxLength(40) propertyType?: string;
}
class ProspectDto {
  @IsString() campaignId!: string;
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @MinLength(7) @MaxLength(30) phone!: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(80) unitLabel?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsBoolean() consent!: boolean;
}
class ApplyDto {
  @IsIn(['PORTAL', 'AGENCY', 'MARKETER', 'AGENT']) kind!: 'PORTAL';
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsEmail() contactEmail?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}
class PartnerUpdateDto {
  @IsOptional() @IsIn(['MPESA', 'BANK']) payoutMethod?: string;
  @IsOptional() @IsString() @MaxLength(200) payoutAccount?: string;
  @IsOptional() @IsString() @MaxLength(300) webhookUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}
class AlertsDto { @IsBoolean() email!: boolean }
class KeyDto { @IsOptional() @IsString() @MaxLength(60) label?: string }
class PayoutDto { @IsOptional() @Type(() => Number) @IsNumber() @Min(1) amount?: number }
class OppQuery {
  @IsOptional() @IsIn(['LEAD', 'SALES']) kind?: 'LEAD' | 'SALES';
  @IsOptional() @IsString() @MaxLength(60) area?: string;
  @IsOptional() @IsString() @MaxLength(30) category?: string;
  @IsOptional() @Type(() => Number) @IsNumber() minPrice?: number;
  @IsOptional() @Type(() => Number) @IsNumber() maxPrice?: number;
  @IsOptional() @Type(() => Number) @IsNumber() minCommission?: number;
}

type Me = { id: string };

/** Developers: their campaigns, the leads and buyers coming in, and confirming sales. */
@ApiTags('Exchange')
@ApiBearerAuth()
@Roles(UserRole.DEVELOPER)
@Controller('exchange/dev')
export class ExchangeDeveloperController {
  constructor(private readonly x: ExchangeService) {}

  @Get('summary') summary(@CurrentUser() u: Me) { return this.x.developerSummary(u.id); }
  @Get('campaigns') list(@CurrentUser() u: Me) { return this.x.campaignsForDeveloper(u.id); }
  @Post('campaigns') create(@CurrentUser() u: Me, @Body() dto: CampaignDto) { return this.x.createCampaign(u.id, dto); }
  @Get('campaigns/:id') one(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.campaignForDeveloper(u.id, id); }
  @Patch('campaigns/:id') update(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: CampaignUpdateDto) { return this.x.updateCampaign(u.id, id, dto); }
  @Post('campaigns/:id/publish') publish(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.publish(u.id, id); }
  @Post('campaigns/:id/status') status(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: StatusDto) { return this.x.setStatus(u.id, id, dto.status); }
  @Get('campaigns/:id/leads') leads(@CurrentUser() u: Me, @Param('id') id: string, @Query('status') status?: string) { return this.x.leadsForDeveloper(u.id, id, status); }
  @Get('campaigns/:id/prospects') prospects(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.prospectsForDeveloper(u.id, id); }
  @Get('campaigns/:id/history') async history(@CurrentUser() u: Me, @Param('id') id: string) { await this.x.campaignForDeveloper(u.id, id); return this.x.events(id); }
  @Post('leads/:id/dispute') dispute(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: ReasonDto) { return this.x.dispute(u.id, id, dto.reason); }
  @Post('prospects/:id/decide') decide(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: DecideDto) { return this.x.decideProspect(u.id, id, dto.approve, dto.reason); }
  @Post('prospects/:id/step') step(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: StepDto) { return this.x.developerStep(u.id, id, dto.status, dto.note); }
  @Post('prospects/:id/sale') sale(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: SaleDto) { return this.x.confirmSale(u.id, id, dto); }
}

/** e-resi agents and agencies: sales opportunities, lead campaigns, their buyers and earnings. */
@ApiTags('Exchange')
@ApiBearerAuth()
@Roles(UserRole.AGENT)
@Controller('exchange/agent')
export class ExchangeAgentController {
  constructor(private readonly x: ExchangeService) {}

  @Get('me') me(@CurrentUser() u: Me) { return this.x.agentPartner(u.id); }
  @Get('alerts') alerts(@CurrentUser() u: Me) { return this.x.alerts(u.id); }
  @Patch('alerts') setAlerts(@CurrentUser() u: Me, @Body() dto: AlertsDto) { return this.x.setAlerts(u.id, dto.email); }
  @Patch('me') async update(@CurrentUser() u: Me, @Body() dto: PartnerUpdateDto) { return this.x.updatePartner(await this.x.agentPartner(u.id), { ...dto, webhookUrl: undefined }); }
  @Get('opportunities') async list(@CurrentUser() u: Me, @Query() q: OppQuery) { return this.x.opportunities(await this.x.agentPartner(u.id), q); }
  @Get('opportunities/:id') async one(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.opportunity(await this.x.agentPartner(u.id), id); }
  @Post('opportunities/:id/join') async join(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: JoinDto) { return this.x.join(await this.x.agentPartner(u.id), id, dto.accept); }
  @Post('opportunities/:id/leave') async leave(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.leave(await this.x.agentPartner(u.id), id); }
  @Get('prospects') async prospects(@CurrentUser() u: Me, @Query('campaignId') campaignId?: string) { return this.x.prospectsForPartner(await this.x.agentPartner(u.id), campaignId); }
  @Post('prospects') async register(@CurrentUser() u: Me, @Body() dto: ProspectDto) { return this.x.registerProspect(await this.x.agentPartner(u.id), dto); }
  @Post('prospects/:id/step') async step(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: StepDto) { return this.x.partnerStep(await this.x.agentPartner(u.id), id, dto.status, dto.note); }
  @Get('leads') async leads(@CurrentUser() u: Me, @Query('campaignId') campaignId?: string) { return this.x.leadsForPartner(await this.x.agentPartner(u.id), campaignId); }
  @Get('wallet') async wallet(@CurrentUser() u: Me) { return this.x.wallet(await this.x.agentPartner(u.id)); }
  @Post('payouts') async payout(@CurrentUser() u: Me, @Body() dto: PayoutDto) { return this.x.requestPayout(await this.x.agentPartner(u.id), dto.amount); }
}

/** External partners (portals, agencies, marketers), signed in on the site. */
@ApiTags('Exchange')
@ApiBearerAuth()
@Controller('exchange/partner')
export class ExchangePartnerController {
  constructor(private readonly x: ExchangeService) {}

  private async me(u: Me) {
    const p = await this.x.partnerOfUser(u.id);
    if (!p) throw new UnauthorizedException('Apply to become an e-resi Exchange partner first');
    return p;
  }
  @Get('me') async get(@CurrentUser() u: Me) { return (await this.x.partnerOfUser(u.id)) ?? null; }
  @Post('apply') apply(@CurrentUser() u: Me, @Body() dto: ApplyDto) { return this.x.apply(u.id, dto); }
  @Get('alerts') alerts(@CurrentUser() u: Me) { return this.x.alerts(u.id); }
  @Patch('alerts') setAlerts(@CurrentUser() u: Me, @Body() dto: AlertsDto) { return this.x.setAlerts(u.id, dto.email); }
  @Patch('me') async update(@CurrentUser() u: Me, @Body() dto: PartnerUpdateDto) { return this.x.updatePartner(await this.me(u), dto); }
  @Get('keys') async keys(@CurrentUser() u: Me) { return this.x.keys(await this.me(u)); }
  @Post('keys') async createKey(@CurrentUser() u: Me, @Body() dto: KeyDto) { return this.x.createKey(await this.me(u), dto.label); }
  @Delete('keys/:id') async revoke(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.revokeKey(await this.me(u), id); }
  @Get('opportunities') async list(@CurrentUser() u: Me, @Query() q: OppQuery) { return this.x.opportunities(await this.me(u), q); }
  @Get('opportunities/:id') async one(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.opportunity(await this.me(u), id); }
  @Post('opportunities/:id/join') async join(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: JoinDto) { return this.x.join(await this.me(u), id, dto.accept); }
  @Post('opportunities/:id/leave') async leave(@CurrentUser() u: Me, @Param('id') id: string) { return this.x.leave(await this.me(u), id); }
  @Get('inventory') async inventory(@CurrentUser() u: Me) { return this.x.inventory(await this.me(u)); }
  @Get('leads') async leads(@CurrentUser() u: Me, @Query('campaignId') campaignId?: string) { return this.x.leadsForPartner(await this.me(u), campaignId); }
  @Post('leads') async submit(@CurrentUser() u: Me, @Body() dto: LeadDto) { return this.x.submitLead(await this.me(u), { ...dto, source: 'FORM' }); }
  @Get('prospects') async prospects(@CurrentUser() u: Me, @Query('campaignId') campaignId?: string) { return this.x.prospectsForPartner(await this.me(u), campaignId); }
  @Post('prospects') async register(@CurrentUser() u: Me, @Body() dto: ProspectDto) { return this.x.registerProspect(await this.me(u), dto); }
  @Post('prospects/:id/step') async step(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: StepDto) { return this.x.partnerStep(await this.me(u), id, dto.status, dto.note); }
  @Get('wallet') async wallet(@CurrentUser() u: Me) { return this.x.wallet(await this.me(u)); }
  @Post('payouts') async payout(@CurrentUser() u: Me, @Body() dto: PayoutDto) { return this.x.requestPayout(await this.me(u), dto.amount); }
}

/**
 * The partner API, for a partner's own systems. Authenticated with an API key
 * in the X-Api-Key header (created on the partner dashboard).
 */
@ApiTags('Exchange API')
@ApiHeader({ name: 'X-Api-Key', required: true })
@Public()
@UseGuards(SupportThrottlerGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('exchange/v1')
export class ExchangeApiController {
  constructor(private readonly x: ExchangeService) {}

  private async partner(key?: string) {
    const p = await this.x.partnerByKey(key);
    if (!p) throw new UnauthorizedException('Missing or invalid API key');
    return p;
  }
  @Get('inventory') async inventory(@Headers('x-api-key') k?: string) { return this.x.inventory(await this.partner(k)); }
  @Get('campaigns') async campaigns(@Headers('x-api-key') k: string | undefined, @Query() q: OppQuery) { return this.x.opportunities(await this.partner(k), q); }
  @Get('campaigns/:id') async campaign(@Headers('x-api-key') k: string | undefined, @Param('id') id: string) { return this.x.opportunity(await this.partner(k), id); }
  @Post('campaigns/:id/join') async join(@Headers('x-api-key') k: string | undefined, @Param('id') id: string, @Body() dto: JoinDto) { return this.x.join(await this.partner(k), id, dto.accept); }
  @Post('leads') async lead(@Headers('x-api-key') k: string | undefined, @Headers('idempotency-key') idem: string | undefined, @Body() dto: LeadDto) {
    return this.x.submitLead(await this.partner(k), { ...dto, idempotencyKey: idem?.slice(0, 100), source: 'API' });
  }
  @Get('leads') async leads(@Headers('x-api-key') k: string | undefined, @Query('campaignId') campaignId?: string, @Query('status') status?: string) { return this.x.leadsForPartner(await this.partner(k), campaignId, status); }
  @Post('prospects') async prospect(@Headers('x-api-key') k: string | undefined, @Body() dto: ProspectDto) { return this.x.registerProspect(await this.partner(k), dto); }
  @Get('prospects') async prospects(@Headers('x-api-key') k: string | undefined, @Query('campaignId') campaignId?: string) { return this.x.prospectsForPartner(await this.partner(k), campaignId); }
  @Get('earnings') async earnings(@Headers('x-api-key') k?: string) { return this.x.wallet(await this.partner(k)); }
}

class SettingsDto {
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(50) feePercent?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60) reviewDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(730) duplicateDays?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) minPayout?: number;
}
class PartnerStatusDto { @IsIn(['APPROVED', 'REJECTED', 'SUSPENDED']) status!: 'APPROVED'; @IsOptional() @IsString() @MaxLength(500) reason?: string }
class LeadDecisionDto { @IsBoolean() accept!: boolean; @IsOptional() @IsString() @MaxLength(500) reason?: string }
class SettleDto { @IsBoolean() paid!: boolean; @IsOptional() @IsString() @MaxLength(120) reference?: string; @IsOptional() @IsString() @MaxLength(500) reason?: string }
class FundDto { @IsString() @MinLength(3) @MaxLength(200) reference!: string }
class AdminStatusDto { @IsIn(['ACTIVE', 'PAUSED', 'ARCHIVED']) status!: 'ACTIVE' }

/** Admin → Exchange: partners, campaigns, disputes, payouts and settings. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/exchange')
export class ExchangeAdminController {
  constructor(private readonly x: ExchangeService) {}

  @Get('overview') overview() { return this.x.adminOverview(); }
  @Patch('settings') settings(@Body() dto: SettingsDto) { return this.x.saveSettings(dto); }
  @Get('partners') partners(@Query('status') status?: string) { return this.x.adminPartners(status); }
  @Post('partners/:id/status') partnerStatus(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: PartnerStatusDto) { return this.x.setPartnerStatus(u.id, id, dto.status, dto.reason); }
  @Get('campaigns') campaigns() { return this.x.adminCampaigns(); }
  @Post('campaigns/:id/status') campaignStatus(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: AdminStatusDto) { return this.x.adminCampaignStatus(u.id, id, dto.status); }
  @Post('campaigns/:id/funded') funded(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: FundDto) { return this.x.markFunded(id, u.id, `admin: ${dto.reference}`); }
  @Get('campaigns/:id/history') history(@Param('id') id: string) { return this.x.events(id); }
  @Get('leads') leads(@Query('status') status = 'DISPUTED') { return this.x.adminLeads(status); }
  @Post('leads/:id/decide') decide(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: LeadDecisionDto) { return this.x.decideLead(u.id, id, dto.accept, dto.reason); }
  @Get('payouts') payouts(@Query('status') status?: string) { return this.x.adminPayouts(status); }
  @Post('payouts/:id/settle') settle(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: SettleDto) { return this.x.settlePayout(u.id, id, dto.paid, dto.reference, dto.reason); }
}
