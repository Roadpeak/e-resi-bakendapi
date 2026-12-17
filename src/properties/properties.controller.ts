import { parseNear } from './near.util.js';
import { Throttle } from '@nestjs/throttler';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard.js';
import {
  NotFoundException,
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PropertyStatus, UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CreatePropertyDto } from './dto/create-property.dto.js';
import { QueryPropertiesDto } from './dto/query-properties.dto.js';
import { UpdateBrandingDto } from './dto/update-branding.dto.js';
import { UpdatePropertyDto } from './dto/update-property.dto.js';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { PlaceNameService } from './place-name.service.js';
import { NearbyPlacesService } from './nearby-places.service.js';
import { PropertiesService } from './properties.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { goneListing } from './gone.js';

@ApiTags('Properties')
@Controller('properties')
export class PropertiesController {
  constructor(
    private readonly propertiesService: PropertiesService,
    private readonly nearby: NearbyPlacesService,
    private readonly places: PlaceNameService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Public: browse active properties' })
  findAll(@Query() query: QueryPropertiesDto) {
    return this.propertiesService.findAll(query);
  }

  /**
   * MUST stay above ':slug' — that is an unconstrained single-segment
   * wildcard and would otherwise match the literal word "nearby-suggestions"
   * and try to look it up as a property.
   */
  @Get('nearby-suggestions')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Developer: suggest nearby landmarks around a point, for the '
      + '"Nearby" list. Suggestions only — nothing is saved.',
  })
  @ApiQuery({ name: 'lat', required: true })
  @ApiQuery({ name: 'lng', required: true })
  @ApiQuery({ name: 'radius', required: false, description: 'Metres, default 3000' })
  nearbySuggestions(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
    @Query('radius') radius?: string,
  ) {
    const latitude = Number.parseFloat(lat);
    const longitude = Number.parseFloat(lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
      || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new BadRequestException('lat and lng must be valid coordinates');
    }
    const parsedRadius = Number.parseInt(radius ?? '', 10);
    // Capped: a wider box means more results to filter and more load on a
    // shared public endpoint, for landmarks too far away to be selling points.
    const metres = Number.isFinite(parsedRadius)
      ? Math.min(Math.max(parsedRadius, 250), 10_000)
      : 3000;
    return this.nearby.suggest(latitude, longitude, metres);
  }

  /**
   * Roughly where the visitor is, from what Cloudflare adds to the request.
   * Good to a city at best. Above ':slug' for the same reason as above.
   */
  @Public()
  @Get('visitor-area')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Public: the visitor\'s rough position, from their connection' })
  visitorArea(@Headers() h: Record<string, string | undefined>) {
    const lat = Number.parseFloat(h['cf-iplatitude'] ?? '');
    const lng = Number.parseFloat(h['cf-iplongitude'] ?? '');
    const country = h['cf-ipcountry']?.toUpperCase();
    return {
      city: h['cf-ipcity'] ?? null,
      country: country && !['XX', 'T1'].includes(country) ? country : null,
      latitude: Number.isFinite(lat) && Number.isFinite(lng) ? lat : null,
      longitude: Number.isFinite(lat) && Number.isFinite(lng) ? lng : null,
    };
  }

  /** What people call the place at a position the visitor shared. */
  @Public()
  @Get('place-name')
  // Phone networks put many people behind one address, so this is generous.
  @UseGuards(SupportThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Public: the neighbourhood or town at a position' })
  async placeName(@Query('lat') lat: string, @Query('lng') lng: string) {
    const at = parseNear(`${lat},${lng}`, undefined);
    if (!at || !lat || !lng) throw new BadRequestException('lat and lng must be valid coordinates');
    return { place: await this.places.at(at.lat, at.lng) };
  }

  /** Above ':slug' for the same reason as nearby-suggestions. */
  @Public()
  @Get('domain/:host')
  @ApiOperation({ summary: 'Public: which development a custom domain serves' })
  resolveDomain(@Param('host') host: string) {
    return this.propertiesService.resolveDomain(host);
  }

  @Get(':slug/domain-status')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Owner: whether the custom domain reaches this development yet' })
  domainStatus(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.propertiesService.domainStatus(slug, user.id, user.role);
  }

  @Post(':slug/subdomain/activate')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Owner: activate the e-resi address (invoiced unless free)' })
  activateSubdomain(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.propertiesService.activateSubdomain(slug, user.id, user.role);
  }

  @Post(':slug/domain-check')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Owner: re-check (or retry) the custom domain connection now' })
  domainCheck(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.propertiesService.domainCheck(slug, user.id, user.role);
  }

  /** A taken-down listing (development or rental) by its old link: what it was and live homes like it. 404 when there was never one. */
  @Public()
  @Get('gone/:slug')
  @ApiOperation({ summary: 'Public: what an archived listing was, and similar live homes' })
  async gone(@Param('slug') slug: string) {
    const g = await goneListing(this.prisma, slug);
    if (!g) throw new NotFoundException('No taken-down listing at that address');
    return g;
  }

  @Public()
  @Get(':slug/handled-by/:agentId')
  @ApiOperation({ summary: 'Public: whether an agent handles this property' })
  handledBy(@Param('slug') slug: string, @Param('agentId') agentId: string) {
    return this.propertiesService.handledBy(slug, agentId);
  }

  @Public()
  @UseGuards(OptionalJwtGuard)
  @Get(':slug')
  @ApiOperation({ summary: 'Public: get property detail by slug. Whoever manages it also gets its working papers' })
  findBySlug(@Param('slug') slug: string, @CurrentUser() user: { id: string; role: UserRole } | null) {
    return this.propertiesService.findBySlug(slug, user);
  }

  @Post()
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer or agent: create a listing. Admin: create one for a developer (managedContact)' })
  create(
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: CreatePropertyDto,
  ) {
    return this.propertiesService.create(user.id, dto, user.role);
  }

  @Get('my/listings')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer or agent: list own properties. Admin: the ones e-resi runs' })
  findMyProperties(
    @CurrentUser() user: { id: string; role: UserRole },
    @Query() query: QueryPropertiesDto,
  ) {
    return this.propertiesService.findMyProperties(user.id, query, user.role);
  }

  @Patch(':slug')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Admin: update property' })
  update(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: UpdatePropertyDto,
  ) {
    return this.propertiesService.update(slug, user.id, user.role, dto);
  }

  @Patch(':slug/branding')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Admin: update mini-site branding' })
  updateBranding(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: UpdateBrandingDto,
  ) {
    return this.propertiesService.updateBranding(slug, user.id, user.role, dto);
  }

  @Patch(':slug/status')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Admin: publish, archive, or change property status' })
  setStatus(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body('status') status: PropertyStatus,
  ) {
    return this.propertiesService.setStatus(slug, user.id, user.role, status);
  }

  @Delete(':slug')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Admin: archive (soft delete) a property' })
  archive(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.propertiesService.archive(slug, user.id, user.role);
  }

  /**
   * Separate from the archive route above rather than a flag on it: these are
   * different actions with different consequences, and an irreversible delete
   * should never be one query parameter away from a reversible hide.
   */
  @Delete(':slug/permanent')
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Admin: permanently delete a draft or archived property' })
  remove(
    @Param('slug') slug: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.propertiesService.remove(slug, user.id, user.role);
  }
}
