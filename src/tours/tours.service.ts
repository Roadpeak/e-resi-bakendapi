import { canManageProperty, PRIVATE_DEVELOPER, PRIVATE_AGENT } from '../properties/property-owner.js';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { FilmService } from '../media/film.service.js';
import { JobsService } from '../media/jobs.service.js';
import { StorageService } from '../media/storage.service.js';
import { syncTourFlags } from './tour-flags.js';
import type { UpdateCinematicSceneDto, UpdateVRSceneDto } from './dto/update-scene.dto.js';
import type { CreateCinematicSceneDto } from './dto/create-cinematic-scene.dto.js';
import type { CreateFloorPlanDto } from './dto/create-floor-plan.dto.js';
import type { CreateTourSceneDto, CreateTourSectionDto } from './dto/create-tour-section.dto.js';

@Injectable()
export class ToursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
    private readonly films: FilmService,
  ) {}

  private async assertOwner(propertySlug: string, userId: string, userRole: UserRole) {
    const property = await this.prisma.property.findUnique({
      where: { slug: propertySlug },
      include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } },
    });
    if (!property) throw new NotFoundException('Property not found');
    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }
    return property;
  }

  // ─── Cinematic Scenes ─────────────────────────────────────────────────────

  async addCinematicScene(slug: string, userId: string, userRole: UserRole, dto: CreateCinematicSceneDto) {
    const property = await this.assertOwner(slug, userId, userRole);
    const scene = await this.prisma.cinematicScene.create({
      data: {
        propertyId: property.id,
        label: dto.label,
        sublabel: dto.sublabel,
        category: dto.category,
        videoUrl: dto.videoUrl,
        thumbnailUrl: dto.thumbnailUrl,
        order: dto.order ?? (await this.prisma.cinematicScene.count({ where: { propertyId: property.id } })),
      },
    });
    await syncTourFlags(this.prisma, property.id);
    const { jobId } = await this.prepareFilm(slug, scene.id, userId, userRole);
    return { ...scene, jobId };
  }

  async listCinematicScenes(slug: string) {
    const property = await this.prisma.property.findUnique({ where: { slug } });
    if (!property) throw new NotFoundException('Property not found');
    return this.prisma.cinematicScene.findMany({
      where: { propertyId: property.id },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Rename a film, change its cover or where it belongs. */
  async updateCinematicScene(slug: string, id: string, userId: string, userRole: UserRole, dto: UpdateCinematicSceneDto) {
    const property = await this.assertOwner(slug, userId, userRole);
    const { count } = await this.prisma.cinematicScene.updateMany({ where: { id, propertyId: property.id }, data: dto });
    if (!count) throw new NotFoundException('That film is no longer there');
    return this.prisma.cinematicScene.findUnique({ where: { id } });
  }

  async reorderCinematic(slug: string, userId: string, userRole: UserRole, ids: string[]) {
    const property = await this.assertOwner(slug, userId, userRole);
    await this.prisma.$transaction(ids.map((id, order) =>
      this.prisma.cinematicScene.updateMany({ where: { id, propertyId: property.id }, data: { order } })));
    return { message: 'Order saved' };
  }

  /**
   * Make a film play anywhere, and swap it in when it is ready.
   *
   * The upload stays visible meanwhile. Films that are not in our storage, and
   * servers without the tools, keep the file exactly as it was uploaded.
   */
  async prepareFilm(slug: string, id: string, userId: string, userRole: UserRole) {
    const property = await this.assertOwner(slug, userId, userRole);
    const scene = await this.prisma.cinematicScene.findFirst({ where: { id, propertyId: property.id } });
    if (!scene) throw new NotFoundException('That film is no longer there');
    if (FilmService.isPrepared(scene.videoUrl)) return { jobId: null };
    if (!this.storage.isOurs(scene.videoUrl) || !(await this.films.available())) return { jobId: null };
    const job = this.jobs.start(userId, `film:${scene.id}`, async (report) => {
      const made = await this.films.prepare(scene.videoUrl, report);
      // Only if it is still the same film: someone may have replaced or removed it.
      await this.prisma.cinematicScene.updateMany({
        where: { id: scene.id, videoUrl: scene.videoUrl },
        data: { videoUrl: made.videoUrl, ...(!scene.thumbnailUrl && made.thumbnailUrl && { thumbnailUrl: made.thumbnailUrl }) },
      });
      return made;
    });
    return { jobId: job.id };
  }

  async removeCinematicScene(id: string, userId: string, userRole: UserRole) {
    const scene = await this.prisma.cinematicScene.findUnique({
      where: { id },
      include: { property: { include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } } },
    });
    if (!scene) throw new NotFoundException('Scene not found');
    if (!canManageProperty(scene.property, userId, userRole)) {
      throw new ForbiddenException('Access denied');
    }
    await this.prisma.cinematicScene.delete({ where: { id } });
    await syncTourFlags(this.prisma, scene.propertyId);
    return { message: 'Scene deleted' };
  }

  // ─── 3D Tour Sections + Scenes ────────────────────────────────────────────

  async addTourSection(slug: string, userId: string, userRole: UserRole, dto: CreateTourSectionDto) {
    const property = await this.assertOwner(slug, userId, userRole);
    const section = await this.prisma.tourSection3D.create({
      data: { propertyId: property.id, label: dto.label, order: dto.order ?? 0 },
    });
    return section;
  }

  async addTourScene(sectionId: string, userId: string, userRole: UserRole, dto: CreateTourSceneDto) {
    const section = await this.prisma.tourSection3D.findUnique({
      where: { id: sectionId },
      include: { property: { include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } } },
    });
    if (!section) throw new NotFoundException('Tour section not found');
    if (!canManageProperty(section.property, userId, userRole)) {
      throw new ForbiddenException('Access denied');
    }
    const scene = await this.prisma.tourScene3D.create({
      data: {
        sectionId,
        label: dto.label,
        description: dto.description,
        imageUrl: dto.imageUrl,
        videoUrl: dto.videoUrl,
        thumbnailUrl: dto.thumbnailUrl,
        cameraPreset: dto.cameraPreset ?? 'INTERIOR',
        order: dto.order ?? 0,
      },
    });
    await syncTourFlags(this.prisma, section.propertyId);
    return scene;
  }

  async list3DTour(slug: string) {
    const property = await this.prisma.property.findUnique({ where: { slug } });
    if (!property) throw new NotFoundException('Property not found');
    return this.prisma.tourSection3D.findMany({
      where: { propertyId: property.id },
      include: { scenes: { orderBy: { order: 'asc' } } },
      orderBy: { order: 'asc' },
    });
  }

  async removeTourSection(id: string, userId: string, userRole: UserRole) {
    const section = await this.prisma.tourSection3D.findUnique({
      where: { id },
      include: { property: { include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } } },
    });
    if (!section) throw new NotFoundException('Section not found');
    if (!canManageProperty(section.property, userId, userRole)) {
      throw new ForbiddenException('Access denied');
    }
    await this.prisma.tourSection3D.delete({ where: { id } });
    await syncTourFlags(this.prisma, section.propertyId);
    return { message: 'Section and its scenes deleted' };
  }

  /** Remove a single 3D scene (leaving its section intact). */
  async remove3DScene(id: string, userId: string, userRole: UserRole) {
    const scene = await this.prisma.tourScene3D.findUnique({
      where: { id },
      include: { section: { include: { property: { include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } } } } },
    });
    if (!scene) throw new NotFoundException('Scene not found');
    if (!canManageProperty(scene.section.property, userId, userRole)) {
      throw new ForbiddenException('Access denied');
    }
    await this.prisma.tourScene3D.delete({ where: { id } });
    await syncTourFlags(this.prisma, scene.section.propertyId);
    return { message: 'Scene deleted' };
  }

  // ─── VR Tour Scenes ───────────────────────────────────────────────────────

  async addVRScene(slug: string, userId: string, userRole: UserRole, dto: CreateTourSceneDto) {
    const property = await this.assertOwner(slug, userId, userRole);
    const scene = await this.prisma.tourSceneVR.create({
      data: {
        propertyId: property.id,
        label: dto.label,
        description: dto.description,
        imageUrl: dto.imageUrl,
        videoUrl: dto.videoUrl,
        thumbnailUrl: dto.thumbnailUrl,
        cameraPreset: dto.cameraPreset ?? 'INTERIOR',
        order: dto.order ?? (await this.prisma.tourSceneVR.count({ where: { propertyId: property.id } })),
      },
    });
    await syncTourFlags(this.prisma, property.id);
    return scene;
  }

  async updateVRScene(slug: string, id: string, userId: string, userRole: UserRole, dto: UpdateVRSceneDto) {
    const property = await this.assertOwner(slug, userId, userRole);
    const { count } = await this.prisma.tourSceneVR.updateMany({ where: { id, propertyId: property.id }, data: dto });
    if (!count) throw new NotFoundException('That view is no longer there');
    return this.prisma.tourSceneVR.findUnique({ where: { id } });
  }

  async reorderVR(slug: string, userId: string, userRole: UserRole, ids: string[]) {
    const property = await this.assertOwner(slug, userId, userRole);
    await this.prisma.$transaction(ids.map((id, order) =>
      this.prisma.tourSceneVR.updateMany({ where: { id, propertyId: property.id }, data: { order } })));
    return { message: 'Order saved' };
  }

  async listVRTour(slug: string) {
    const property = await this.prisma.property.findUnique({ where: { slug } });
    if (!property) throw new NotFoundException('Property not found');
    return this.prisma.tourSceneVR.findMany({
      where: { propertyId: property.id },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async removeVRScene(id: string, userId: string, userRole: UserRole) {
    const scene = await this.prisma.tourSceneVR.findUnique({
      where: { id },
      include: { property: { include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } } },
    });
    if (!scene) throw new NotFoundException('VR scene not found');
    if (!canManageProperty(scene.property, userId, userRole)) {
      throw new ForbiddenException('Access denied');
    }
    await this.prisma.tourSceneVR.delete({ where: { id } });
    await syncTourFlags(this.prisma, scene.propertyId);
    return { message: 'VR scene deleted' };
  }

  // ─── Floor Plans ──────────────────────────────────────────────────────────

  async addFloorPlan(slug: string, userId: string, userRole: UserRole, dto: CreateFloorPlanDto) {
    const property = await this.assertOwner(slug, userId, userRole);
    return this.prisma.floorPlan.create({
      data: {
        propertyId: property.id,
        name: dto.name,
        imageUrl: dto.imageUrl,
        bedrooms: dto.bedrooms,
        bathrooms: dto.bathrooms,
        sqm: dto.sqm,
        sqft: dto.sqft,
        order: dto.order ?? 0,
      },
    });
  }

  async listFloorPlans(slug: string) {
    const property = await this.prisma.property.findUnique({ where: { slug } });
    if (!property) throw new NotFoundException('Property not found');
    return this.prisma.floorPlan.findMany({
      where: { propertyId: property.id },
      orderBy: { order: 'asc' },
    });
  }

  async removeFloorPlan(id: string, userId: string, userRole: UserRole) {
    const plan = await this.prisma.floorPlan.findUnique({
      where: { id },
      include: { property: { include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } } },
    });
    if (!plan) throw new NotFoundException('Floor plan not found');
    if (!canManageProperty(plan.property, userId, userRole)) {
      throw new ForbiddenException('Access denied');
    }
    /**
     * Release the units pointing at it first.
     *
     * Unit.floorPlanId is a bare column with no foreign key, so deleting the
     * plan leaves those units holding a dead id — and the unit page treats a
     * set-but-missing plan as "already resolved", so it would show no layout
     * at all rather than falling back to the matching one.
     */
    await this.prisma.unit.updateMany({
      where: { floorPlanId: id },
      data: { floorPlanId: null },
    });

    await this.prisma.floorPlan.delete({ where: { id } });
    return { message: 'Floor plan deleted' };
  }
}
