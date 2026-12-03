import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../media/storage.service.js';
import { summariseGlb, GlbError, type GlbSummary } from './glb.js';
import { JobsService } from '../media/jobs.service.js';
import { ModelOptimiserService } from '../media/model-optimiser.service.js';
import { syncTourFlags } from '../tours/tour-flags.js';
import { PanoramaService } from './panorama/panorama.service.js';
import type {
  PublishMeshDto,
  UpsertTwinDto,
  CreateWaypointDto,
  UpdateWaypointDto,
  CreateTagDto,
} from './dto/twin.dto.js';

/**
 * Digital twins — the building geometry behind a 3D tour.
 *
 * Everything here is admin-only by design. We produce these models ourselves,
 * so a developer uploading their own would bypass the capture and cleanup that
 * makes one usable.
 */

/** Above this a phone struggles. Said, not refused. */
const TRIANGLE_BUDGET = 400_000;
const SIZE_BUDGET_BYTES = 25 * 1024 * 1024;

@Injectable()
export class TwinsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly panorama: PanoramaService,
    private readonly jobs: JobsService,
    private readonly models: ModelOptimiserService,
  ) {}

  /**
   * Every model for a property, the one to open first at the front.
   *
   * A list rather than a single record: a development is captured in pieces —
   * the building, a show unit, the amenity deck — and the viewer offers them
   * as a switcher.
   */
  async list(slug: string) {
    const property = await this.prisma.property.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!property) throw new NotFoundException('Property not found');

    return this.prisma.digitalTwin.findMany({
      where: { propertyId: property.id },
      orderBy: [{ isPrimary: 'desc' }, { order: 'asc' }, { createdAt: 'asc' }],
      include: {
        waypoints: { orderBy: { order: 'asc' } },
        tags: true,
      },
    });
  }

  /**
   * Attach an uploaded .glb to a property.
   *
   * The file is already in storage, sent in parts. Its header is read first, so
   * a mislabelled or corrupt model is refused at once, while whoever exported it
   * can still do something about it. The rest is a background job: the model is
   * made smaller, given a quick preview, and only then shown to visitors.
   */
  async publishMesh(slug: string, user: { id: string; role: UserRole }, dto: PublishMeshDto) {
    this.assertAdmin(user.role);
    const property = await this.prisma.property.findUnique({ where: { slug }, select: { id: true } });
    if (!property) throw new NotFoundException('Property not found');
    if (dto.twinId) await this.requireTwin(dto.twinId, slug);

    const summary = await this.summarise(dto.url);
    const job = this.jobs.start(user.id, `twin:${property.id}:${dto.url}`, async (report) => {
      const made = await this.models.optimise(dto.url, report);
      report('Publishing', 98);
      const data = {
        meshUrl: made.url, proxyUrl: made.previewUrl, triangles: made.triangles, fileSizeBytes: made.bytes,
      };
      let twinId = dto.twinId;
      if (twinId) {
        // The 360° views were taken inside the old model.
        await this.prisma.$transaction([
          this.prisma.digitalTwin.update({ where: { id: twinId }, data }),
          this.prisma.twinWaypoint.updateMany({ where: { twinId }, data: { panoramaUrl: null, panoramaAt: null } }),
        ]);
      } else {
        const count = await this.prisma.digitalTwin.count({ where: { propertyId: property.id } });
        twinId = (await this.prisma.digitalTwin.create({
          data: {
            propertyId: property.id, label: dto.label?.trim() || 'Full building', kind: (dto.twinKind as never) ?? 'BUILDING',
            // The first model uploaded is the one the viewer opens on.
            isPrimary: count === 0, order: count, ...data,
          },
        })).id;
      }
      await syncTourFlags(this.prisma, property.id);
      return { twinId, bytes: made.bytes, bytesBefore: made.bytesBefore, triangles: made.triangles, warnings: warningsFor(made) };
    });
    return { jobId: job.id, summary };
  }

  /** Make a model that is already published load faster. Nothing moves, so stops, tags and views stay right. */
  async shrink(slug: string, twinId: string, user: { id: string; role: UserRole }) {
    this.assertAdmin(user.role);
    const twin = await this.requireTwin(twinId, slug);
    const job = this.jobs.start(user.id, `shrink:${twin.id}`, async (report) => {
      const made = await this.models.optimise(twin.meshUrl, report);
      await this.prisma.digitalTwin.update({
        where: { id: twin.id },
        data: { meshUrl: made.url, proxyUrl: made.previewUrl ?? twin.proxyUrl, triangles: made.triangles, fileSizeBytes: made.bytes },
      });
      return { twinId: twin.id, bytes: made.bytes, bytesBefore: made.bytesBefore, triangles: made.triangles, warnings: warningsFor(made) };
    });
    return { jobId: job.id };
  }

  /** Read what a stored .glb contains from its header alone. */
  private async summarise(url: string): Promise<GlbSummary> {
    try {
      const head = await this.storage.readStart(url, 20);
      const json = head.byteLength >= 20 && head.readUInt32LE(0) === 0x46546c67 ? head.readUInt32LE(12) : 0;
      if (json > 64 * 1024 * 1024) throw new GlbError('That glTF binary is malformed.');
      const summary = summariseGlb(json ? await this.storage.readStart(url, 20 + json) : head);
      if (!summary.meshes) throw new GlbError('That model is empty: there are no shapes in it.');
      // The header states the whole file's length; only the start was read.
      return { ...summary, bytes: head.readUInt32LE(8) };
    } catch (err) {
      // The parser's messages say what to do about it, so they are passed on.
      if (err instanceof GlbError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  async update(slug: string, twinId: string, role: UserRole, dto: UpsertTwinDto) {
    this.assertAdmin(role);
    const twin = await this.requireTwin(twinId, slug);
    const rescaled = dto.scale !== undefined && dto.scale !== twin.scale;
    if (rescaled) {
      // Stops and tags sit in the scaled model, so they move with it.
      const by = dto.scale! / twin.scale;
      const where = { twinId: twin.id };
      const m = (k: string) => ({ [k]: { multiply: by } });
      await this.prisma.$transaction([
        this.prisma.twinWaypoint.updateMany({ where, data: { ...m('posX'), ...m('posY'), ...m('posZ'), ...m('lookX'), ...m('lookY'), ...m('lookZ') } }),
        this.prisma.twinTag.updateMany({ where, data: { ...m('posX'), ...m('posY'), ...m('posZ') } }),
      ]);
    }

    // Only one model opens by default, so promoting one demotes the rest.
    if (dto.isPrimary) {
      await this.prisma.digitalTwin.updateMany({
        where: { propertyId: twin.propertyId },
        data: { isPrimary: false },
      });
    }

    return this.prisma.digitalTwin.update({
      where: { id: twin.id },
      data: {
        ...(dto.scale !== undefined && { scale: dto.scale }),
        ...(dto.scaleVerified !== undefined && { scaleVerified: dto.scaleVerified }),
        ...(dto.floors !== undefined && { floors: dto.floors }),
        ...(dto.originX !== undefined && { originX: dto.originX }),
        ...(dto.originY !== undefined && { originY: dto.originY }),
        ...(dto.originZ !== undefined && { originZ: dto.originZ }),
        ...(dto.capturedAt !== undefined && { capturedAt: new Date(dto.capturedAt) }),
        ...(dto.label !== undefined && { label: dto.label }),
        ...(dto.kind !== undefined && { kind: dto.kind as never }),
        ...(dto.posterUrl !== undefined && { posterUrl: dto.posterUrl }),
        ...(dto.isPrimary !== undefined && { isPrimary: dto.isPrimary }),
        ...(dto.order !== undefined && { order: dto.order }),
      },
      include: { waypoints: { orderBy: { order: 'asc' } }, tags: true },
    });
  }

  async remove(twinId: string, role: UserRole) {
    this.assertAdmin(role);

    const twin = await this.requireTwin(twinId);
    await this.prisma.digitalTwin.delete({ where: { id: twin.id } });

    const left = await this.prisma.digitalTwin.findMany({
      where: { propertyId: twin.propertyId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });

    // Removing the model a property opened on would otherwise leave the
    // switcher with nothing selected.
    if (twin.isPrimary && left.length) {
      await this.prisma.digitalTwin.update({
        where: { id: left[0].id },
        data: { isPrimary: true },
      });
    }

    await syncTourFlags(this.prisma, twin.propertyId);
    return { message: 'Model removed' };
  }

  // ─── Waypoints ─────────────────────────────────────────────────────────────

  async addWaypoint(twinId: string, role: UserRole, dto: CreateWaypointDto) {
    this.assertAdmin(role);

    const twin = await this.requireTwin(twinId);
    const count = await this.prisma.twinWaypoint.count({ where: { twinId: twin.id } });

    return this.prisma.twinWaypoint.create({
      data: {
        twinId: twin.id,
        label: dto.label,
        caption: dto.caption,
        route: dto.route,
        posX: dto.posX,
        posY: dto.posY,
        posZ: dto.posZ,
        lookX: dto.lookX ?? 0,
        lookY: dto.lookY ?? 0,
        lookZ: dto.lookZ ?? 0,
        floor: dto.floor ?? 0,
        order: dto.order ?? count,
      },
    });
  }

  /**
   * Edit a stop in place.
   *
   * Moving one invalidates its panorama — the image was rendered from the old
   * spot, and showing it from the new one would put the visitor somewhere the
   * caption does not describe. So a change of position clears panoramaUrl,
   * which puts the stop back in the queue for the next `?stale=true` bake
   * rather than leaving a quietly wrong image in place.
   *
   * Re-aiming does not clear it. The panorama is a full sphere: where the
   * camera looks is a viewer-side heading, not something baked into the image,
   * so changing the look direction costs nothing to re-render.
   */
  async updateWaypoint(id: string, role: UserRole, dto: UpdateWaypointDto) {
    this.assertAdmin(role);

    const existing = await this.prisma.twinWaypoint.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Waypoint not found');

    const moved =
      (dto.posX !== undefined && dto.posX !== existing.posX) ||
      (dto.posY !== undefined && dto.posY !== existing.posY) ||
      (dto.posZ !== undefined && dto.posZ !== existing.posZ);

    return this.prisma.twinWaypoint.update({
      where: { id },
      data: {
        ...dto,
        ...(moved ? { panoramaUrl: null, panoramaAt: null } : {}),
      },
    });
  }

  /**
   * Put the stops in a given order.
   *
   * One transaction rather than a request per stop: a drag that reorders six
   * stops would otherwise be six round trips, and a failure halfway leaves the
   * tour in an order nobody chose.
   */
  async reorderWaypoints(twinId: string, role: UserRole, ids: string[]) {
    this.assertAdmin(role);

    const twin = await this.requireTwin(twinId);
    const owned = await this.prisma.twinWaypoint.findMany({
      where: { twinId: twin.id },
      select: { id: true },
    });
    const ownedIds = new Set(owned.map((w) => w.id));

    // Reject an id from another twin rather than silently skipping it: a
    // mismatch means the client is out of date, and reordering half a tour is
    // worse than refusing.
    const foreign = ids.filter((id) => !ownedIds.has(id));
    if (foreign.length) {
      throw new BadRequestException('Some stops do not belong to this model');
    }
    if (ids.length !== owned.length) {
      throw new BadRequestException(
        `Expected ${owned.length} stops, got ${ids.length} — reload and try again`,
      );
    }

    await this.prisma.$transaction(
      ids.map((id, order) => this.prisma.twinWaypoint.update({ where: { id }, data: { order } })),
    );
    return { message: 'Order saved' };
  }

  async removeWaypoint(id: string, role: UserRole) {
    this.assertAdmin(role);
    await this.prisma.twinWaypoint.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('Waypoint not found');
    });
    return { message: 'Stop removed' };
  }

  /**
   * Take a 360° view from every stop.
   *
   * Around twenty-five seconds a stop, so it runs as a job. It used to hold the
   * request open, and past about three stops Cloudflare closed it: the page said
   * it had failed while the server carried on and finished.
   *
   * `stale` takes only the missing ones, the common case: one stop moved.
   */
  async bakePanoramas(slug: string, twinId: string, user: { id: string; role: UserRole }, opts: { stale?: boolean } = {}) {
    this.assertAdmin(user.role);
    const twin = await this.requireTwin(twinId, slug);
    if (!this.panorama.available()) throw new BadRequestException('360° views can’t be made on this server: it has no browser installed');

    const stops = await this.prisma.twinWaypoint.findMany({ where: { twinId: twin.id }, orderBy: { order: 'asc' } });
    if (!stops.length) throw new BadRequestException('Place at least one stop first');
    const todo = opts.stale ? stops.filter((w) => !w.panoramaUrl) : stops;
    if (!todo.length) return { jobId: null, message: 'Every stop already has its 360° view' };

    const job = this.jobs.start(user.id, `bake:${twin.id}`, async (report) => {
      report('Opening the model', 2);
      let made = 0;
      await this.panorama.bake(twin.meshUrl, twin.scale, todo, async (p) => {
        made += 1;
        // Saved as each is made, and only if the stop has not moved meanwhile.
        const from = todo.find((w) => w.id === p.waypointId)!;
        await this.prisma.twinWaypoint.updateMany({
          where: { id: p.waypointId, posX: from.posX, posY: from.posY, posZ: from.posZ },
          data: { panoramaUrl: p.url, panoramaAt: new Date() },
        });
        report(`${made} of ${todo.length} views made`, (made / todo.length) * 100);
      });
      if (!made) throw new Error('No views could be made from this model');
      return { baked: made, total: todo.length };
    });
    return { jobId: job.id, message: null };
  }

  // ─── Tags ──────────────────────────────────────────────────────────────────

  async addTag(twinId: string, role: UserRole, dto: CreateTagDto) {
    this.assertAdmin(role);

    const twin = await this.requireTwin(twinId);
    return this.prisma.twinTag.create({
      data: {
        twinId: twin.id,
        title: dto.title,
        body: dto.body,
        posX: dto.posX,
        posY: dto.posY,
        posZ: dto.posZ,
        floor: dto.floor ?? 0,
      },
    });
  }

  async removeTag(id: string, role: UserRole) {
    this.assertAdmin(role);
    await this.prisma.twinTag.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('Tag not found');
    });
    return { message: 'Tag removed' };
  }

  private assertAdmin(role: UserRole) {
    if (role !== UserRole.ADMIN) throw new ForbiddenException('Only e-resi staff can change a 3D tour');
  }

  private async requireTwin(twinId: string, slug?: string) {
    const twin = await this.prisma.digitalTwin.findFirst({ where: { id: twinId, ...(slug && { property: { slug } }) } });
    if (!twin) throw new NotFoundException('That 3D model could not be found');
    return twin;
  }
}

/** What is still heavy about a model after it has been made smaller. Said, not refused. */
function warningsFor(m: { triangles: number; bytes: number }): string[] {
  const out: string[] = [];
  if (m.triangles > TRIANGLE_BUDGET * 1.1) out.push(`It still has ${m.triangles.toLocaleString()} triangles, so it may stutter on a phone or in a headset.`);
  if (m.bytes > SIZE_BUDGET_BYTES) out.push(`It is still ${(m.bytes / 1048576).toFixed(0)} MB, a long wait on mobile data. Export it with fewer or smaller pictures.`);
  return out;
}
