import { Injectable } from '@nestjs/common';
import { fork } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StorageService } from './storage.service.js';
import type { Report } from './jobs.service.js';

export interface OptimisedModel {
  url: string;
  /** A light version shown first, when it is worth having. */
  previewUrl: string | null;
  triangles: number;
  bytes: number;
  bytesBefore: number;
}

interface WorkerMessage { step?: string; percent?: number; done?: boolean; error?: string; triangles: number; bytes: number; previewBytes: number }

const TIMEOUT_MS = 12 * 60_000;
/** Below this a preview would arrive no sooner than the real thing. */
const PREVIEW_WORTH_IT = 1.2 * 1024 * 1024;

/**
 * Makes a .glb small enough to open on a phone.
 *
 * Exports arrive at 30–300 MB with print-sized pictures and shapes nobody
 * compressed. Doing this here means whoever uploads does not have to know that.
 */
@Injectable()
export class ModelOptimiserService {
  constructor(private readonly storage: StorageService) {}

  async optimise(url: string, report: Report): Promise<OptimisedModel> {
    const dir = await mkdtemp(join(tmpdir(), 'glb-'));
    const [input, output, preview] = ['in.glb', 'out.glb', 'preview.glb'].map((f) => join(dir, f));
    try {
      report('Fetching the model', 2);
      await this.storage.downloadTo(url, input);
      const before = (await stat(input)).size;
      const made = await this.run(input, output, preview, report);

      report('Saving', 95);
      // A model that was already well prepared can come out larger. It is kept as
      // it was, under the name that marks it as done.
      const better = made.bytes < before * 0.95;
      const size = better ? made.bytes : before;
      const { url: main } = await this.save(better ? output : input);
      const previewUrl = size > PREVIEW_WORTH_IT && made.previewBytes < size * 0.5
        ? (await this.save(preview)).url
        : null;
      return { url: main, previewUrl, triangles: made.triangles, bytes: size, bytesBefore: before };
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** Files we have prepared end in .web.glb, so nothing is done twice. */
  static isPrepared(url: string) { return /\.web\.glb$/.test(url); }

  private save(path: string) {
    const name = `${this.storage.newName()}.web.glb`;
    return this.storage.uploadPath('tours', path, name, 'model/gltf-binary', name);
  }

  private run(input: string, output: string, preview: string, report: Report): Promise<WorkerMessage> {
    return new Promise((resolve, reject) => {
      const child = fork(join(__dirname, 'model-worker.js'), [input, output, preview], {
        execArgv: ['--max-old-space-size=1536'], stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      });
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('The model took too long to process. Simplify it and upload it again.')); }, TIMEOUT_MS);
      let failure = '';
      let result: WorkerMessage | null = null;
      child.stderr?.on('data', (d: Buffer) => { failure = `${failure}${d}`.slice(-400); });
      child.on('message', (m: WorkerMessage) => {
        if (m.error) failure = m.error;
        else if (m.done) result = m;
        else if (m.step) report(m.step, m.percent);
      });
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', () => {
        clearTimeout(timer);
        if (result) resolve(result);
        else reject(new Error(failure ? `The model could not be processed: ${failure.trim().split('\n').pop()}` : 'The model is too large for the server to process. Simplify it and upload it again.'));
      });
    });
  }
}
