import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { FilmService } from '../media/film.service.js';
import { JobsService } from '../media/jobs.service.js';
import { ModelOptimiserService } from '../media/model-optimiser.service.js';
import { StorageService } from '../media/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Let the server settle after a deploy before starting heavy work. */
const DELAY_MS = 90_000;

/**
 * Prepares tours published before uploads were prepared automatically.
 *
 * Each model and film is replaced in the listing by a version that loads
 * quickly. The original stays in storage, and once a file carries the "ready"
 * name it is never touched again, so after the first run this finds nothing.
 */
@Injectable()
export class TourUpkeepService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TourUpkeepService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly models: ModelOptimiserService,
    private readonly films: FilmService,
    private readonly storage: StorageService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV !== 'production' && process.env.TOUR_UPKEEP !== 'true') return;
    setTimeout(() => void this.run().catch((e) => this.logger.warn(`Upkeep: ${(e as Error).message}`)),
      process.env.TOUR_UPKEEP === 'true' ? 1000 : DELAY_MS).unref();
  }

  private async run() {
    const twins = await this.prisma.digitalTwin.findMany({ select: { id: true, meshUrl: true, proxyUrl: true } });
    for (const t of twins) {
      if (ModelOptimiserService.isPrepared(t.meshUrl) || !this.storage.isOurs(t.meshUrl)) continue;
      this.jobs.start('upkeep', `shrink:${t.id}`, async (report) => {
        const made = await this.models.optimise(t.meshUrl, report);
        await this.prisma.digitalTwin.updateMany({
          where: { id: t.id, meshUrl: t.meshUrl },
          data: { meshUrl: made.url, proxyUrl: made.previewUrl ?? t.proxyUrl, triangles: made.triangles, fileSizeBytes: made.bytes },
        });
        this.logger.log(`Model ${t.id}: ${mb(made.bytesBefore)} → ${mb(made.bytes)}`);
      });
    }

    // The homepage's outside and inside models.
    const shown = await this.prisma.platformSetting.findMany({ where: { key: { in: ['home_3d_exterior_url', 'home_3d_interior_url'] } } });
    for (const s of shown) {
      if (!s.value || ModelOptimiserService.isPrepared(s.value) || !this.storage.isOurs(s.value)) continue;
      this.jobs.start('upkeep', `model:${s.value}`, async (report) => {
        const made = await this.models.optimise(s.value, report);
        await this.prisma.platformSetting.updateMany({ where: { key: s.key, value: s.value }, data: { value: made.url } });
        this.logger.log(`Homepage model: ${mb(made.bytesBefore)} → ${mb(made.bytes)}`);
      });
    }

    if (!(await this.films.available())) return;
    const films = await this.prisma.cinematicScene.findMany({ select: { id: true, videoUrl: true, thumbnailUrl: true } });
    for (const f of films) {
      if (FilmService.isPrepared(f.videoUrl) || !this.storage.isOurs(f.videoUrl)) continue;
      this.jobs.start('upkeep', `film:${f.id}`, async (report) => {
        const made = await this.films.prepare(f.videoUrl, report);
        await this.prisma.cinematicScene.updateMany({
          where: { id: f.id, videoUrl: f.videoUrl },
          data: { videoUrl: made.videoUrl, ...(!f.thumbnailUrl && made.thumbnailUrl && { thumbnailUrl: made.thumbnailUrl }) },
        });
        this.logger.log(`Film ${f.id} prepared`);
      });
    }
  }
}

const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
