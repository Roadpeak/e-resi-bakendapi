import { BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { SupportThrottlerGuard } from '../support/support-throttler.guard.js';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard.js';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { StorageService } from '../media/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { createHash } from 'crypto';
import { Logger } from '@nestjs/common';

export class CreateAppReleaseDto {
  @IsString() @Matches(/^\d+\.\d+\.\d+$/, { message: 'Version looks like 1.0.2' }) version: string;
  @IsInt() @Min(1) @Max(2_000_000_000) build: number;
  @IsString() @IsNotEmpty() @MaxLength(1000) url: string;
  @IsInt() @Min(1) sizeBytes: number;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class AppPingDto {
  @IsIn(['android', 'ios']) platform: 'android' | 'ios';
  /** Random id the app makes on first launch. */
  @IsString() @Matches(/^[A-Za-z0-9-]{16,64}$/) installId: string;
  @IsOptional() @IsString() @MaxLength(20) version?: string;
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000) build?: number;
}

/** Nairobi calendar day, so a phone opening the app counts once a day. */
const nairobiDay = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

const shape = (r: { id: string; version: string; build: number; url: string; sizeBytes: number; sha256: string | null; notes: string | null; createdAt: Date }) => ({
  id: r.id, version: r.version, build: r.build, url: r.url, sizeBytes: r.sizeBytes, sha256: r.sha256, notes: r.notes, publishedAt: r.createdAt,
});

const logger = new Logger('AppReleases');
const hashing = new Set<string>();

/**
 * Works out a build's checksum from the uploaded file itself, once, in the
 * background, so the app can tell a broken download from a good one.
 */
async function fingerprint(prisma: PrismaService, id: string, url: string) {
  if (hashing.has(id)) return;
  hashing.add(id);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const h = createHash('sha256');
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) { h.update(chunk); size += chunk.length; }
    await prisma.appRelease.update({ where: { id }, data: { sha256: h.digest('hex'), sizeBytes: size } });
  } catch (e) {
    logger.warn(`Checksum for ${id}: ${(e as Error).message}`);
  } finally {
    hashing.delete(id);
  }
}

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
    if (r && !r.sha256) void fingerprint(this.prisma, r.id, r.url);
    return r ? shape(r) : null;
  }


  /** Someone used e-resi.com/app/android (the web counts it; link-preview bots are left out there). */
  @Public()
  @UseGuards(SupportThrottlerGuard)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('android/downloads')
  async download() {
    const r = await this.prisma.appRelease.findFirst({ where: { platform: 'ANDROID' }, orderBy: { build: 'desc' }, select: { version: true, build: true } });
    await this.prisma.appEvent.create({ data: { platform: 'android', kind: 'DOWNLOAD', version: r?.version, build: r?.build } });
    return { ok: true };
  }

  /**
   * The app's own ping: first launch counts as an install, and every day it
   * is opened counts once. Repeats are ignored by the unique index.
   */
  @Public()
  @UseGuards(SupportThrottlerGuard, OptionalJwtGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('ping')
  async ping(@Body() dto: AppPingDto, @CurrentUser() user: { id: string } | null) {
    const userId = user?.id ?? null;
    const day = nairobiDay();
    const base = { platform: dto.platform, installId: dto.installId, version: dto.version, build: dto.build, userId };
    await this.prisma.appEvent.createMany({
      data: [{ ...base, kind: 'INSTALL', day: 'install' }, { ...base, kind: 'OPEN', day }],
      skipDuplicates: true,
    });
    // Signed in after today's first open (or switched account): today counts for them.
    if (userId) {
      await this.prisma.appEvent.updateMany({ where: { installId: dto.installId, kind: 'OPEN', day, NOT: { userId } }, data: { userId, version: dto.version, build: dto.build } });
    }
    return { ok: true };
  }
}

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/app-releases')
export class AdminAppReleasesController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Admin: app downloads, installs and phones using it' })
  async stats() {
    const DAY = 86_400_000;
    const since = (d: number) => new Date(Date.now() - d * DAY);
    const count = (kind: string, days?: number, platform?: string) => this.prisma.appEvent.count({
      where: { kind, ...(days ? { createdAt: { gte: since(days) } } : {}), ...(platform ? { platform } : {}) },
    });
    const active = async (days: number) => (await this.prisma.appEvent.groupBy({
      by: ['installId'], where: { kind: 'OPEN', createdAt: { gte: since(days) } },
    })).length;
    const [downloads, downloads7, downloads30, installs, installs7, installsAndroid, installsIos, active1, active7, active30] = await Promise.all([
      count('DOWNLOAD'), count('DOWNLOAD', 7), count('DOWNLOAD', 30),
      count('INSTALL'), count('INSTALL', 7), count('INSTALL', undefined, 'android'), count('INSTALL', undefined, 'ios'),
      active(1), active(7), active(30),
    ]);
    // Phones by the version they last opened, newest first.
    const last = await this.prisma.appEvent.findMany({
      where: { kind: 'OPEN', createdAt: { gte: since(30) } }, orderBy: { createdAt: 'desc' },
      select: { installId: true, platform: true, version: true, build: true }, take: 20_000,
    });
    const seen = new Set<string>(); const byVersion = new Map<string, number>();
    for (const e of last) {
      if (!e.installId || seen.has(e.installId)) continue;
      seen.add(e.installId);
      const k = `${e.platform === 'ios' ? 'iPhone' : 'Android'} ${e.version ?? '?'}${e.build ? ` (${e.build})` : ''}`;
      byVersion.set(k, (byVersion.get(k) ?? 0) + 1);
    }
    // Downloads per day, last 30 days.
    const rows = await this.prisma.appEvent.findMany({ where: { kind: 'DOWNLOAD', createdAt: { gte: since(30) } }, select: { createdAt: true } });
    const perDay: Record<string, number> = {};
    for (const r of rows) { const d = new Date(r.createdAt.getTime() + 3 * 3_600_000).toISOString().slice(0, 10); perDay[d] = (perDay[d] ?? 0) + 1; }
    // Signed-in people using the app, most recent first.
    const opens = await this.prisma.appEvent.findMany({
      where: { kind: 'OPEN', userId: { not: null }, createdAt: { gte: since(90) } }, orderBy: { createdAt: 'desc' },
      select: { userId: true, platform: true, version: true, createdAt: true }, take: 20_000,
    });
    const perUser = new Map<string, { last: Date; platform: string; version: string | null; days: number }>();
    for (const e of opens) {
      const u = perUser.get(e.userId!);
      if (u) u.days += 1; else perUser.set(e.userId!, { last: e.createdAt, platform: e.platform, version: e.version, days: 1 });
    }
    const ids = [...perUser.keys()].slice(0, 300);
    const people = ids.length ? await this.prisma.user.findMany({
      where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true, email: true, role: true, avatarUrl: true },
    }) : [];
    const users = ids.map((id) => {
      const p = people.find((x) => x.id === id); const u = perUser.get(id)!;
      return p && { id, name: `${p.firstName} ${p.lastName}`.trim() || p.email, email: p.email, role: p.role, avatarUrl: p.avatarUrl,
        platform: u.platform, version: u.version, lastOpenedAt: u.last, daysActive: u.days };
    }).filter(Boolean);
    const anonymousToday = await this.prisma.appEvent.count({ where: { kind: 'OPEN', day: nairobiDay(), userId: null } });

    return {
      users, signedInUsers: perUser.size, anonymousToday,
      downloads: { total: downloads, week: downloads7, month: downloads30, perDay },
      installs: { total: installs, week: installs7, android: installsAndroid, ios: installsIos },
      active: { today: active1, week: active7, month: active30 },
      versions: [...byVersion.entries()].map(([version, phones]) => ({ version, phones })).sort((a, b) => b.phones - a.phones),
    };
  }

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
    void fingerprint(this.prisma, r.id, r.url);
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
