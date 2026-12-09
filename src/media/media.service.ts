import { canManageProperty, ownerUserId, PRIVATE_DEVELOPER, PRIVATE_AGENT } from '../properties/property-owner.js';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { MediaType, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PART_BYTES, StorageService, UploadFolder } from './storage.service.js';
import { JobsService } from './jobs.service.js';
import { ModelOptimiserService } from './model-optimiser.service.js';
import type { FinishPartsDto, StartPartsDto } from './dto/parts.dto.js';
import type { AddMediaDto } from './dto/add-media.dto.js';
import type { PresignUploadDto } from './dto/presign-upload.dto.js';

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
    private readonly models: ModelOptimiserService,
  ) {}

  // ─── Uploads in parts ──────────────────────────────────────────────────────

  /**
   * A ticket names the upload and who started it, signed, so nothing has to be
   * remembered here and nobody can add to or finish someone else's upload.
   */
  private sign(body: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET')).update(`upload-parts:${body}`).digest('base64url');
  }

  private ticket(t: { key: string; uploadId: string; user: string; size: number }) {
    const body = Buffer.from(JSON.stringify(t)).toString('base64url');
    return `${body}.${this.sign(body)}`;
  }

  private openTicket(ticket: string, userId: string) {
    const [body = '', sig = ''] = ticket.split('.');
    const want = Buffer.from(this.sign(body));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw new ForbiddenException('That upload is not yours');
    const t = JSON.parse(Buffer.from(body, 'base64url').toString()) as { key: string; uploadId: string; user: string; size: number };
    if (t.user !== userId) throw new ForbiddenException('That upload is not yours');
    return t;
  }

  async startParts(userId: string, dto: StartPartsDto, role?: string) {
    // App builds are published to everyone who downloads the app: admins only.
    if (dto.folder === 'apps' && role !== 'ADMIN') throw new ForbiddenException('Only e-resi admins can upload app builds.');
    const up = await this.storage.startParts((dto.folder ?? 'tours') as UploadFolder, dto.fileName);
    return { ticket: this.ticket({ ...up, user: userId, size: dto.size }), partBytes: PART_BYTES };
  }

  async putPart(userId: string, ticket: string, part: number, body?: Buffer) {
    const t = this.openTicket(ticket, userId);
    if (!body?.length) throw new BadRequestException('That part was empty');
    if (!Number.isInteger(part) || part < 1 || part > Math.ceil(t.size / PART_BYTES)) throw new BadRequestException('That part is not part of this file');
    return { part, etag: await this.storage.putPart(t.key, t.uploadId, part, body) };
  }

  async finishParts(userId: string, dto: FinishPartsDto) {
    const t = this.openTicket(dto.ticket, userId);
    if (new Set(dto.parts.map((p) => p.part)).size !== Math.ceil(t.size / PART_BYTES)) throw new BadRequestException('Some of the file is missing. Please upload it again.');
    return { ...(await this.storage.finishParts(t.key, t.uploadId, dto.parts)), sizeBytes: t.size };
  }

  async abortParts(userId: string, ticket: string) {
    const t = this.openTicket(ticket, userId);
    await this.storage.abortParts(t.key, t.uploadId);
    return { message: 'Upload cancelled' };
  }

  // ─── Making a model load quickly ───────────────────────────────────────────

  optimiseModel(userId: string, url: string) {
    if (!this.storage.isOurs(url)) throw new BadRequestException('That model is not in e-resi storage. Upload it first.');
    const job = this.jobs.start(userId, `model:${url}`, (report) => this.models.optimise(url, report));
    return { jobId: job.id };
  }

  job(id: string, user: { id: string; role: string }) { return this.jobs.get(id, user); }

  // ─── Presigned upload URL ──────────────────────────────────────────────────

  async getPresignedUrl(dto: PresignUploadDto) {
    return this.storage.presignedUploadUrl(
      (dto.folder ?? 'properties') as UploadFolder,
      dto.fileName,
      dto.mimeType,
    );
  }

  // ─── Server-side upload (multipart/form-data) ──────────────────────────────

  async uploadFile(
    folder: UploadFolder,
    file: Express.Multer.File,
  ) {
    return this.storage.upload(folder, file.originalname, file.buffer, file.mimetype);
  }

  // ─── Add media record to property ─────────────────────────────────────────

  async addToProperty(
    propertySlug: string,
    userId: string,
    userRole: UserRole,
    dto: AddMediaDto,
  ) {
    const property = await this.prisma.property.findUnique({
      where: { slug: propertySlug },
      include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } },
    });
    if (!property) throw new NotFoundException('Property not found');
    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }

    return this.prisma.mediaAsset.create({
      data: {
        propertyId: property.id,
        type: dto.type,
        url: dto.url,
        thumbnailUrl: dto.thumbnailUrl,
        title: dto.title,
        order: dto.order ?? 0,
        isFeatured: dto.isFeatured ?? false,
        sizeBytes: dto.sizeBytes,
        mimeType: dto.mimeType,
      },
    });
  }

  // ─── Add media record to rent listing ─────────────────────────────────────

  async addToRentListing(
    rentListingId: string,
    userId: string,
    userRole: UserRole,
    dto: AddMediaDto,
  ) {
    const listing = await this.prisma.rentListing.findUnique({
      where: { id: rentListingId },
      include: { developer: { omit: PRIVATE_DEVELOPER }, managingAgent: { select: { userId: true } } },
    });
    if (!listing) throw new NotFoundException('Rent listing not found');
    // Owners photograph their own units — that is the entire point of an
    // owner listing: the building's hero carries over, the interiors are
    // theirs to shoot. Managing agents can upload too; the developer only
    // when the listing is theirs or delegated to them.
    const isOwner = listing.ownerId === userId;
    const isManagingAgent = listing.managingAgent?.userId === userId;
    const developerMayManage =
      ownerUserId(listing) === userId &&
      (listing.ownerId === null || listing.managerKind === 'DEVELOPER');
    if (userRole !== UserRole.ADMIN && !isOwner && !isManagingAgent && !developerMayManage) {
      throw new ForbiddenException('You do not manage this rent listing');
    }

    return this.prisma.mediaAsset.create({
      data: {
        rentListingId,
        type: dto.type,
        url: dto.url,
        thumbnailUrl: dto.thumbnailUrl,
        title: dto.title,
        order: dto.order ?? 0,
        isFeatured: dto.isFeatured ?? false,
        sizeBytes: dto.sizeBytes,
        mimeType: dto.mimeType,
      },
    });
  }

  // ─── List media for a property ─────────────────────────────────────────────

  async listForProperty(propertySlug: string, type?: MediaType) {
    const property = await this.prisma.property.findUnique({ where: { slug: propertySlug } });
    if (!property) throw new NotFoundException('Property not found');

    return this.prisma.mediaAsset.findMany({
      where: { propertyId: property.id, ...(type && { type }) },
      orderBy: [{ isFeatured: 'desc' }, { order: 'asc' }, { createdAt: 'asc' }],
    });
  }

  // ─── Delete media ──────────────────────────────────────────────────────────

  async remove(id: string, userId: string, userRole: UserRole) {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id },
      include: {
        property: { include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } },
        rentListing: { include: { developer: { omit: PRIVATE_DEVELOPER }, managingAgent: { select: { userId: true } } } },
      },
    });
    if (!asset) throw new NotFoundException('Media asset not found');

    const ownerOfProperty = ownerUserId(asset.property) === userId;
    const ownerOfListing = ownerUserId(asset.rentListing) === userId
      || asset.rentListing?.managingAgent?.userId === userId
      || (!!asset.rentListing && asset.rentListing.ownerId === userId);

    if (userRole !== UserRole.ADMIN && !ownerOfProperty && !ownerOfListing) {
      throw new ForbiddenException('You do not own this media asset');
    }

    // Derive the Cloudinary key from the delivery URL for deletion
    const key = this.storage.keyFromUrl(asset.url);
    if (key) await this.storage.delete(key);

    await this.prisma.mediaAsset.delete({ where: { id } });
    return { message: 'Media asset deleted' };
  }

  // ─── Reorder media ─────────────────────────────────────────────────────────

  async reorder(propertySlug: string, userId: string, userRole: UserRole, orderedIds: string[]) {
    const property = await this.prisma.property.findUnique({
      where: { slug: propertySlug },
      include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } },
    });
    if (!property) throw new NotFoundException('Property not found');
    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }

    await this.prisma.$transaction(
      orderedIds.map((id, index) =>
        // Only this development's own photos move, whatever ids were sent.
        this.prisma.mediaAsset.updateMany({ where: { id, propertyId: property.id }, data: { order: index } }),
      ),
    );

    return { message: 'Media reordered' };
  }
}
