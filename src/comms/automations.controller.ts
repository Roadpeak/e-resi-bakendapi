import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator.js';
import { AutomationsService } from './automations.service.js';

class SettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsInt() @Min(30) @Max(3600) gapSeconds?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5000) dailyLimit?: number;
  @IsOptional() @IsInt() @Min(0) @Max(23) startHour?: number;
  @IsOptional() @IsInt() @Min(1) @Max(24) endHour?: number;
  @IsOptional() @IsInt() @Min(1) @Max(60) restDays?: number;
  @IsOptional() @IsBoolean() verifiedOnly?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1000) invitesPerDay?: number;
}
class CopyDto {
  @IsOptional() @IsString() @MaxLength(200) subject?: string;
  @IsOptional() @IsString() @MaxLength(200) preheader?: string;
  @IsOptional() @IsString() @MaxLength(200) heading?: string;
  @IsOptional() @IsString() @MaxLength(10_000) body?: string;
  @IsOptional() @IsString() @MaxLength(60) ctaLabel?: string;
  @IsOptional() @IsInt() @Min(1) @Max(365) cooldownDays?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) @Max(50) maxPerPerson?: number | null;
}
class RuleDto extends CopyDto { @IsOptional() @IsBoolean() enabled?: boolean }
class PreviewDto extends CopyDto { @IsOptional() @IsEmail() email?: string }
class TestDto extends CopyDto { @IsEmail() to!: string }

/** Admin → Emails → Automatic. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/comms/automations')
export class AutomationsController {
  constructor(private readonly auto: AutomationsService) {}

  @Get() overview() { return this.auto.overview(); }
  @Patch('settings') settings(@Body() dto: SettingsDto) { return this.auto.saveSettings(dto); }
  @Get('sends/:id') viewSend(@Param('id') id: string) { return this.auto.viewSend(id); }
  @Get('invite-sends/:id') viewInviteSend(@Param('id') id: string) { return this.auto.viewInviteSend(id); }
  @Get('owner-sends/:id') viewOwnerSend(@Param('id') id: string) { return this.auto.viewOwnerSend(id); }
  @Get('sends') sends(@Query('key') key?: string, @Query('page') page?: string) { return this.auto.sends(key || undefined, Math.max(1, Number(page) || 1)); }
  @Patch(':key') save(@Param('key') key: string, @Body() dto: RuleDto) { return this.auto.saveRule(key, dto); }
  @Post(':key/reset') reset(@Param('key') key: string) { return this.auto.resetRule(key); }
  @Post(':key/preview') preview(@Param('key') key: string, @Body() dto: PreviewDto) {
    const { email, ...copy } = dto;
    return this.auto.preview(key, copy, email);
  }
  @Post(':key/test') test(@Param('key') key: string, @Body() dto: TestDto) {
    const { to, ...copy } = dto;
    return this.auto.test(key, to, copy);
  }
}
