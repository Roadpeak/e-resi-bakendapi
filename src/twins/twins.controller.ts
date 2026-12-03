import {
  Body, Controller, Delete, Get, Param, Patch, Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import {
  CreateTagDto,
  CreateWaypointDto,
  PublishMeshDto,
  UpdateWaypointDto,
  UpsertTwinDto,
} from './dto/twin.dto.js';
import { TwinsService } from './twins.service.js';

@ApiTags('Digital twins')
@Controller('properties/:slug/twin')
export class TwinsController {
  constructor(private readonly service: TwinsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Public: every 3D model for a property, with stops and tags' })
  list(@Param('slug') slug: string) {
    return this.service.list(slug);
  }

  @Post('mesh')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: publish an uploaded .glb. Returns a job to follow at /media/jobs/:id.' })
  publishMesh(@Param('slug') slug: string, @CurrentUser() user: { id: string; role: UserRole }, @Body() dto: PublishMeshDto) {
    return this.service.publishMesh(slug, user, dto);
  }

  @Post(':twinId/shrink')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: make a published model load faster. Returns a job.' })
  shrink(@Param('slug') slug: string, @Param('twinId') twinId: string, @CurrentUser() user: { id: string; role: UserRole }) {
    return this.service.shrink(slug, twinId, user);
  }

  @Patch(':twinId')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: label, kind, scale, floors and capture details' })
  update(
    @Param('slug') slug: string,
    @Param('twinId') twinId: string,
    @CurrentUser() user: { role: UserRole },
    @Body() dto: UpsertTwinDto,
  ) {
    return this.service.update(slug, twinId, user.role, dto);
  }

  @Delete(':twinId')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: remove one model' })
  remove(@Param('twinId') twinId: string, @CurrentUser() user: { role: UserRole }) {
    return this.service.remove(twinId, user.role);
  }

  @Post(':twinId/waypoints')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: add a stop to the guided tour' })
  addWaypoint(
    @Param('twinId') twinId: string,
    @CurrentUser() user: { role: UserRole },
    @Body() dto: CreateWaypointDto,
  ) {
    return this.service.addWaypoint(twinId, user.role, dto);
  }

  @Patch('waypoints/:id')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: edit a stop (moving it clears its panorama)' })
  updateWaypoint(
    @Param('id') id: string,
    @CurrentUser() user: { role: UserRole },
    @Body() dto: UpdateWaypointDto,
  ) {
    return this.service.updateWaypoint(id, user.role, dto);
  }

  @Patch(':twinId/waypoints/order')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: reorder the stops' })
  reorderWaypoints(
    @Param('twinId') twinId: string,
    @CurrentUser() user: { role: UserRole },
    @Body() body: { ids: string[] },
  ) {
    return this.service.reorderWaypoints(twinId, user.role, body.ids ?? []);
  }

  @Delete('waypoints/:id')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: remove a stop' })
  removeWaypoint(@Param('id') id: string, @CurrentUser() user: { role: UserRole }) {
    return this.service.removeWaypoint(id, user.role);
  }

  @Post(':twinId/panoramas')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: take a 360° view from every stop. Returns a job.' })
  bakePanoramas(
    @Param('slug') slug: string,
    @Param('twinId') twinId: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Query('stale') stale?: string,
  ) {
    return this.service.bakePanoramas(slug, twinId, user, { stale: stale === 'true' });
  }

  @Post(':twinId/tags')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: pin a tag in the model' })
  addTag(
    @Param('twinId') twinId: string,
    @CurrentUser() user: { role: UserRole },
    @Body() dto: CreateTagDto,
  ) {
    return this.service.addTag(twinId, user.role, dto);
  }

  @Delete('tags/:id')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: remove a tag' })
  removeTag(@Param('id') id: string, @CurrentUser() user: { role: UserRole }) {
    return this.service.removeTag(id, user.role);
  }
}
