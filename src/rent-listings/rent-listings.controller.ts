import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard.js';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PropertyCategory, RentListingStatus, UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { IsIn, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { CreateRentListingDto } from './dto/create-rent-listing.dto.js';
import { CreateRentUnitDto } from './dto/create-rent-unit.dto.js';
import { UpdateRentUnitDto } from './dto/update-rent-unit.dto.js';
import { UpdateRentListingDto } from './dto/update-rent-listing.dto.js';
import { RentListingsService } from './rent-listings.service.js';

class BrowseRentListingsDto extends PaginationDto {
  /// Only homes let directly by their owner ("true").
  @IsOptional()
  @IsIn(['true', 'false'])
  landlord?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  /// An area guide's slug (e.g. kilimani-nairobi): listings whose typed
  /// neighbourhood belongs to that area. Drives the /rent/in/<area> pages.
  @IsOptional()
  @IsString()
  @MaxLength(120)
  area?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  /// Rent listings have no category of their own — they inherit the parent
  /// development's, so this filters on property.category (drives /rent/villas,
  /// /rent/commercial and friends).
  @IsOptional()
  @IsEnum(PropertyCategory)
  category?: PropertyCategory;
}

@ApiTags('Rent Listings')
@Controller('rent-listings')
export class RentListingsController {
  constructor(private readonly service: RentListingsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Public: browse rent listings' })
  @ApiQuery({ name: 'city', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'category', enum: PropertyCategory, required: false })
  findAll(@Query() query: BrowseRentListingsDto) {
    return this.service.findAll(query, query.city, query.q, query.category, query.area, query.landlord === 'true');
  }

  @Public()
  @UseGuards(OptionalJwtGuard)
  @Get(':slug')
  @ApiOperation({ summary: 'Public: get rent listing by slug' })
  findBySlug(@Param('slug') slug: string, @CurrentUser() user: { id: string; role: UserRole } | null) {
    return this.service.findBySlug(slug, user);
  }

  @Post()
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer or agent: create rent listing. Admin: create one for a landlord (managedContact)' })
  create(
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: CreateRentListingDto,
  ) {
    return this.service.create(user.id, dto, user.role);
  }

  @Get('my/listings')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer or agent: list own rent listings. Admin: the ones e-resi runs' })
  findMyListings(
    @CurrentUser() user: { id: string; role: UserRole },
    @Query() pagination: PaginationDto,
  ) {
    return this.service.findMyListings(user.id, pagination, user.role);
  }

  @Get(':id/stats')
  @Roles(UserRole.DEVELOPER, UserRole.ADMIN, UserRole.AGENT, UserRole.BUYER, UserRole.INVESTOR, UserRole.TENANT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Manager: visits, contact taps and leads for one rental' })
  stats(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Query('days') days?: string,
  ) {
    return this.service.stats(id, user.id, user.role, days ? Number(days) || 30 : 30);
  }

  @Patch(':id')
  // Wide on purpose: owners (any customer role) and managing agents edit
  // their own listings; the service's management check is the real gate.
  @Roles(UserRole.DEVELOPER, UserRole.ADMIN, UserRole.AGENT, UserRole.BUYER, UserRole.INVESTOR, UserRole.TENANT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Admin: update rent listing' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: UpdateRentListingDto,
  ) {
    return this.service.update(id, user.id, user.role, dto);
  }

  @Patch(':id/status')
  @Roles(UserRole.DEVELOPER, UserRole.ADMIN, UserRole.AGENT, UserRole.BUYER, UserRole.INVESTOR, UserRole.TENANT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Admin: change rent listing status' })
  setStatus(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body('status') status: RentListingStatus,
  ) {
    return this.service.setStatus(id, user.id, user.role, status);
  }

  @Post(':id/units')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer: add unit type to rent listing' })
  addRentUnit(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: CreateRentUnitDto,
  ) {
    return this.service.addRentUnit(id, user.id, user.role, dto);
  }

  @Patch(':id/units/:unitId')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/agent: edit a unit type (rent, availability, size)' })
  updateRentUnit(
    @Param('unitId') unitId: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: UpdateRentUnitDto,
  ) {
    return this.service.updateRentUnit(unitId, user.id, user.role, dto);
  }

  @Delete(':id/units/:unitId')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer: remove unit type from rent listing' })
  removeRentUnit(
    @Param('unitId') unitId: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.service.removeRentUnit(unitId, user.id, user.role);
  }
}
