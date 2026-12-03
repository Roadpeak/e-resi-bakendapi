import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';

/** Work too long to hold a web request open: Cloudflare gives up at 100 seconds. */
export interface Job<T = unknown> {
  id: string;
  ownerId: string;
  /** Names what is being worked on, so asking twice does not do it twice. */
  key: string;
  status: 'waiting' | 'running' | 'done' | 'failed';
  /** What is happening now, for the person watching. */
  step: string;
  /** 0–100, or null when the step cannot be measured. */
  percent: number | null;
  error?: string;
  result?: T;
  finishedAt?: number;
}

export type Report = (step: string, percent?: number | null) => void;

const KEEP_MS = 30 * 60_000;

/**
 * Background jobs, one at a time.
 *
 * One at a time because each is a heavy conversion on the same small server
 * that is answering visitors. Held in memory: a restart loses them, which
 * shows up as "not found", and every job can simply be started again.
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);
  private readonly jobs = new Map<string, Job>();
  private tail: Promise<unknown> = Promise.resolve();

  start<T>(ownerId: string, key: string, work: (report: Report) => Promise<T>): Job<T> {
    const now = Date.now();
    for (const [id, j] of this.jobs) if (j.finishedAt && now - j.finishedAt > KEEP_MS) this.jobs.delete(id);

    const active = [...this.jobs.values()].find((j) => j.key === key && !j.finishedAt);
    if (active) return active as Job<T>;

    const job: Job<T> = {
      id: randomBytes(12).toString('hex'), ownerId, key, status: 'waiting', step: 'Waiting to start', percent: null,
    };
    this.jobs.set(job.id, job);

    this.tail = this.tail.then(async () => {
      job.status = 'running';
      try {
        job.result = await work((step, percent = null) => {
          job.step = step;
          job.percent = percent === null ? null : Math.max(0, Math.min(100, Math.round(percent)));
        });
        job.status = 'done';
        job.percent = 100;
      } catch (err) {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
        this.logger.warn(`${key} failed: ${job.error}`);
      } finally {
        job.finishedAt = Date.now();
      }
    });
    return job;
  }

  get(id: string, user: { id: string; role: string }) {
    const job = this.jobs.get(id);
    if (!job || (job.ownerId !== user.id && user.role !== 'ADMIN')) {
      throw new NotFoundException('That job is no longer running. If it did not finish, start it again.');
    }
    const { ownerId: _owner, key: _key, ...visible } = job;
    return visible;
  }

  /** The job working on `key` right now, if any, so a reopened page can pick it up. */
  activeFor(key: string) {
    return [...this.jobs.values()].find((j) => j.key === key && !j.finishedAt)?.id ?? null;
  }
}
