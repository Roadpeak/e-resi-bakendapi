import { canManageProperty, PRIVATE_DEVELOPER, PRIVATE_AGENT } from '../properties/property-owner.js';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateCinematicSceneDto } from './dto/create-cinematic-scene.dto.js';
import type { CreateFloorPlanDto } from './dto/create-floor-plan.dto.js';
import type { CreateTourSceneDto, CreateTourSectionDto } from './dto/create-tour-section.dto.js';

@Injectable()
export class ToursService {
  constructor(private readonly prisma: PrismaService) {}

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
        order: dto.order ?? 0,
      },
    });
    if (!property.hasCinematicTour) {
      await this.prisma.property.update({ where: { id: property.id }, data: { hasCinematicTour: true } });
    }
    return scene;
  }

  async listCinematicScenes(slug: string) {
    const property = await this.prisma.property.findUnique({ where: { slug } });
    if (!property) throw new NotFoundException('Property not found');
    return this.prisma.cinematicScene.findMany({
      where: { propertyId: property.id },
      orderBy: { order: 'asc' },
    });
  }

  /**
   * Recompute the has*Tour flags from the scenes that actually exist.
   * Adding a scene flips a flag on; without this, deleting the last scene
   * would leave the flag stranded and the public tour page would 404 or crash.
   */
  private async syncTourFlags(propertyId: string) {
    const [cinematic, sections3D, vr] = await Promise.all([
      this.prisma.cinematicScene.count({ where: { propertyId } }),
      this.prisma.tourScene3D.count({ where: { section: { propertyId } } }),
      this.prisma.tourSceneVR.count({ where: { propertyId } }),
    ]);
    await this.prisma.property.update({
      where: { id: propertyId },
      data: {
        hasCinematicTour: cinematic > 0,
        has3DTour: sections3D > 0,
        hasVRTour: vr > 0,
      },
    });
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
    await this.syncTourFlags(scene.propertyId);
    return { message: 'Scene deleted' };
  }

  // ─── 3D Tour Sections + Scenes ────────────────────────────────────────────

  async addTourSection(slug: string, userId: string, userRole: UserRole, dto: CreateTourSectionDto) {
    const property = await this.assertOwner(slug, userId, userRole);
    const section = await this.prisma.tourSection3D.create({
      data: { propertyId: property.id, label: dto.label, order: dto.order ?? 0 },
    });
    if (!property.has3DTour) {
      await this.prisma.property.update({ where: { id: property.id }, data: { has3DTour: true } });
    }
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
    return this.prisma.tourScene3D.create({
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
    await this.syncTourFlags(section.propertyId);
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
    await this.syncTourFlags(scene.section.propertyId);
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
        order: dto.order ?? 0,
      },
    });
    if (!property.hasVRTour) {
      await this.prisma.property.update({ where: { id: property.id }, data: { hasVRTour: true } });
    }
    return scene;
  }

  async listVRTour(slug: string) {
    const property = await this.prisma.property.findUnique({ where: { slug } });
    if (!property) throw new NotFoundException('Property not found');
    return this.prisma.tourSceneVR.findMany({
      where: { propertyId: property.id },
      orderBy: { order: 'asc' },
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
    await this.syncTourFlags(scene.propertyId);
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
