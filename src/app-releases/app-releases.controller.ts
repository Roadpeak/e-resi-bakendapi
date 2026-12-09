import { BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { StorageService } from '../media/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export class CreateAppReleaseDto {
  @IsString() @Matches(/^\d+\.\d+\.\d+$/, { message: 'Version looks like 1.0.2' }) version: string;
  @IsInt() @Min(1) @Max(2_000_000_000) build: number;
  @IsString() @IsNotEmpty() @MaxLength(1000) url: string;
  @IsInt() @Min(1) sizeBytes: number;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

const shape = (r: { id: string; version: string; build: number; url: string; sizeBytes: number; notes: string | null; createdAt: Date }) => ({
  id: r.id, version: r.version, build: r.build, url: r.url, sizeBytes: r.sizeBytes, notes: r.notes, publishedAt: r.createdAt,
});

/** The Android app people download from e-resi.com, newest build first. */
@ApiTags('App')
@Controller('app-releases')
export class AppReleasesController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('android/latest')
  @ApiOperation({ summary: 'The newest Android app build, or null when none is published' })
  async latest() {
    const r = await this.prisma.appRelease.findFirst({ where: { platform: 'ANDROID' }, orderBy: { build: 'desc' } });
    return r ? shape(r) : null;
  }
}

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/app-releases')
export class AdminAppReleasesController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  @Get()
  @ApiOperation({ summary: 'Admin: Android app builds published on the site' })
  async list() {
    const rows = await this.prisma.appRelease.findMany({ where: { platform: 'ANDROID' }, orderBy: { build: 'desc' }, take: 100 });
    return rows.map(shape);
  }

  @Post()
  @ApiOperation({ summary: 'Admin: publish an uploaded Android build' })
  async create(@CurrentUser() user: { id: string }, @Body() dto: CreateAppReleaseDto) {
    if (!this.storage.isOurs(dto.url) || !new URL(dto.url).pathname.endsWith('.apk')) throw new BadRequestException('Upload the .apk here first.');
    const newest = await this.prisma.appRelease.findFirst({ where: { platform: 'ANDROID' }, orderBy: { build: 'desc' } });
    if (newest && dto.build <= newest.build) throw new ConflictException(`The build number must be higher than ${newest.build}, the newest one published. Phones only update to a higher build.`);
    const r = await this.prisma.appRelease.create({
      data: { platform: 'ANDROID', version: dto.version, build: dto.build, url: dto.url, sizeBytes: dto.sizeBytes, notes: dto.notes?.trim() || null, createdById: user.id },
    });
    return shape(r);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Admin: take a build down (the one before it becomes the download again)' })
  async remove(@Param('id') id: string) {
    const r = await this.prisma.appRelease.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('That build is not published');
    await this.prisma.appRelease.delete({ where: { id } });
    return { message: 'Taken down' };
  }
}
