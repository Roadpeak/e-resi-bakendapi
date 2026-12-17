import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FurnishingType, UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { LandlordService } from './landlord.service.js';

class ListingDto {
  @IsIn(['unit', 'house']) kind!: 'unit' | 'house';
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(120) buildingName?: string;
  @IsOptional() @IsString() @MaxLength(40) propertyId?: string;
  @IsString() @MinLength(2) @MaxLength(80) neighborhood!: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsNumber() latitude?: number;
  @IsOptional() @IsNumber() longitude?: number;
  @IsOptional() @IsBoolean() hideExactLocation?: boolean;
  @Type(() => Number) @IsInt() @Min(0) @Max(20) bedrooms!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20) bathrooms?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100000) sqm?: number;
  @Type(() => Number) @IsNumber() @Min(1000) @Max(100_000_000) rent!: number;
  @IsOptional() @IsEnum(FurnishingType) furnishing?: FurnishingType;
  @IsOptional() @IsDateString() availableFrom?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(60) minLeaseTerm?: number;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(60, { each: true }) features?: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @IsUrl({ require_tld: false }, { each: true }) images!: string[];
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
}
class UpdateDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1000) @Max(100_000_000) rent?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20) bedrooms?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20) bathrooms?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) sqm?: number;
  @IsOptional() @IsEnum(FurnishingType) furnishing?: FurnishingType;
  @IsOptional() @IsDateString() availableFrom?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(60) minLeaseTerm?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) features?: string[];
  @IsOptional() @IsBoolean() hideExactLocation?: boolean;
  @IsOptional() @IsString() @MaxLength(80) neighborhood?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsUrl({ require_tld: false }, { each: true }) images?: string[];
  @IsOptional() @IsIn(['AVAILABLE', 'FULLY_LET', 'ARCHIVED']) status?: 'AVAILABLE' | 'FULLY_LET' | 'ARCHIVED';
}
class FeeSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(1_000_000) amount?: number;
}

const LISTERS = [UserRole.LANDLORD, UserRole.BUYER, UserRole.TENANT, UserRole.INVESTOR];
type Me = { id: string };

@ApiTags('Landlord')
@ApiBearerAuth()
@Controller('landlord')
export class LandlordController {
  constructor(private readonly landlord: LandlordService) {}

  /** What listing costs right now (for the form, before signing in too). */
  @Public() @Get('fee')
  fee() { return this.landlord.fee(null).then(({ enabled, amount, currency, due }) => ({ enabled, amount, currency, due })); }

  @Roles(...LISTERS) @Get('fee/mine')
  myFee(@CurrentUser() u: Me) { return this.landlord.fee(u.id); }

  @Roles(UserRole.BUYER, UserRole.TENANT, UserRole.INVESTOR, UserRole.LANDLORD) @Post('become')
  become(@CurrentUser() u: Me) { return this.landlord.become(u.id); }

  @Roles(...LISTERS) @Get('buildings')
  buildings(@Query('q') q = '') { return this.landlord.buildings(String(q).slice(0, 60)); }

  @Roles(...LISTERS) @Get('listings')
  mine(@CurrentUser() u: Me) { return this.landlord.mine(u.id); }

  @Roles(...LISTERS) @Post('listings')
  create(@CurrentUser() u: Me, @Body() dto: ListingDto) { const { phone, ...rest } = dto; return this.landlord.create(u.id, rest, phone); }

  @Roles(...LISTERS) @Get('listings/:id')
  one(@CurrentUser() u: Me, @Param('id') id: string) { return this.landlord.one(u.id, id); }

  @Roles(...LISTERS) @Patch('listings/:id')
  update(@CurrentUser() u: Me, @Param('id') id: string, @Body() dto: UpdateDto) { return this.landlord.update(u.id, id, dto); }

  @Roles(...LISTERS) @Post('listings/:id/pay')
  pay(@CurrentUser() u: Me, @Param('id') id: string) { return this.landlord.pay(u.id, id); }

  @Roles(...LISTERS) @Delete('listings/:id')
  remove(@CurrentUser() u: Me, @Param('id') id: string) { return this.landlord.remove(u.id, id); }

  @Roles(...LISTERS) @Get('leads')
  leads(@CurrentUser() u: Me) { return this.landlord.leads(u.id); }
}

/** Admin → Billing: the landlord listing fee. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/landlord')
export class AdminLandlordController {
  constructor(private readonly landlord: LandlordService) {}

  @Get('settings') settings() { return this.landlord.settings(); }
  @Patch('settings') save(@Body() dto: FeeSettingsDto) { return this.landlord.saveSettings(dto); }
}
