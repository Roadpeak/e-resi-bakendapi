import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StorageService } from './storage.service.js';
import type { Report } from './jobs.service.js';

export interface PreparedFilm { videoUrl: string; thumbnailUrl: string | null }

interface Probe { width: number; height: number; codec: string; audio: string | null; seconds: number; pixFmt: string }

/**
 * Turns an uploaded film into one every browser can play straight away.
 *
 * A camera or an editor exports whatever it likes: 4K, HEVC that Chrome cannot
 * decode, a .mov with its index at the end so nothing plays until the whole
 * file is down. This makes a 1080p H.264 file that starts at once, a lighter
 * 720p copy for phones, and a still for the cover.
 *
 * The finished file is named <id>.web.mp4 and its phone copy <id>.web-720.mp4:
 * the site finds the second from the name of the first.
 */
@Injectable()
export class FilmService {
  private readonly logger = new Logger(FilmService.name);
  private has: Promise<boolean> | null = null;

  constructor(private readonly storage: StorageService) {}

  available() {
    this.has ??= this.exec('ffprobe', ['-version']).then(() => true, () => false);
    return this.has;
  }

  static isPrepared(url: string) { return /\.web\.mp4$/.test(url); }

  async prepare(url: string, report: Report): Promise<PreparedFilm> {
    if (!(await this.available())) throw new Error('Film processing is not set up on this server');
    const dir = await mkdtemp(join(tmpdir(), 'film-'));
    const at = (f: string) => join(dir, f);
    try {
      report('Fetching the film', 2);
      await this.storage.downloadTo(url, at('in'));
      const info = await this.probe(at('in'));

      report('Making the cover picture', 8);
      // A little way in: most films open on black.
      const still = Math.min(2, info.seconds * 0.2);
      await this.ffmpeg(['-ss', String(still), '-i', at('in'), '-frames:v', '1', '-vf', "scale='min(1600,iw)':-2", '-q:v', '3', at('cover.jpg')]);

      const size = (await stat(at('in'))).size;
      const rate = info.seconds ? (size * 8) / info.seconds : Infinity;
      const portrait = info.height > info.width;
      const short = Math.min(info.width, info.height);
      // Already right for the web: only move the index to the front.
      const copy = info.codec === 'h264' && info.pixFmt === 'yuv420p' && short <= 1080 && rate < 7_000_000 && (!info.audio || info.audio === 'aac');
      await this.encode(at('in'), at('full.mp4'), copy ? null : { short: 1080, portrait, crf: 22, max: 6000 }, info, (p) => report('Preparing the film for the web', 10 + p * 0.5));
      await this.encode(at('in'), at('small.mp4'), { short: 720, portrait, crf: 25, max: 1800 }, info, (p) => report('Making the phone version', 60 + p * 0.3));

      report('Saving', 92);
      const base = this.storage.newName();
      const full = await this.storage.uploadPath('tours', at('full.mp4'), `${base}.web.mp4`, 'video/mp4', `${base}.web.mp4`);
      await this.storage.uploadPath('tours', at('small.mp4'), `${base}.web-720.mp4`, 'video/mp4', `${base}.web-720.mp4`);
      const cover = await this.storage.uploadPath('tours', at('cover.jpg'), 'cover.jpg', 'image/jpeg').catch((e) => {
        this.logger.warn(`Cover picture not saved: ${(e as Error).message}`);
        return null;
      });
      return { videoUrl: full.url, thumbnailUrl: cover?.url ?? null };
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async probe(file: string): Promise<Probe> {
    const out = await this.exec('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file])
      .catch(() => { throw new Error('That file could not be read as a film'); });
    const data = JSON.parse(out) as { streams?: any[]; format?: { duration?: string } };
    const v = data.streams?.find((s) => s.codec_type === 'video');
    if (!v) throw new Error('That file has no picture in it');
    const turned = Math.abs(Number(v.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ?? 0)) % 180 === 90;
    return {
      width: turned ? v.height : v.width, height: turned ? v.width : v.height, codec: v.codec_name, pixFmt: v.pix_fmt,
      audio: data.streams?.find((s) => s.codec_type === 'audio')?.codec_name ?? null,
      seconds: Number(data.format?.duration ?? v.duration ?? 0),
    };
  }

  private encode(input: string, output: string, to: { short: number; portrait: boolean; crf: number; max: number } | null, info: Probe, progress: (percent: number) => void) {
    const maps = ['-map', '0:v:0', '-map', '0:a:0?'];
    const how = to
      ? ['-vf', to.portrait ? `scale='min(${to.short},iw)':-2` : `scale=-2:'min(${to.short},ih)'`,
         '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', String(to.crf),
         '-maxrate', `${to.max}k`, '-bufsize', `${to.max * 2}k`, '-force_key_frames', 'expr:gte(t,n_forced*2)',
         '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-threads', '2']
      : ['-c', 'copy'];
    return this.ffmpeg(['-i', input, ...maps, ...how, '-map_metadata', '-1', '-movflags', '+faststart', output], (s) => {
      if (info.seconds) progress(Math.min(100, (s / info.seconds) * 100));
    });
  }

  /** Niced, and on two threads, so visitors' pages come first. */
  private ffmpeg(args: string[], onSeconds?: (s: number) => void) {
    return this.exec('nice', ['-n', '15', 'ffmpeg', '-y', '-v', 'error', '-threads', '2', '-progress', 'pipe:1', '-nostats', ...args], (chunk) => {
      const us = /out_time_us=(\d+)/.exec(chunk);
      if (us) onSeconds?.(Number(us[1]) / 1e6);
    });
  }

  private exec(cmd: string, args: string[], onOut?: (s: string) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const timer = setTimeout(() => child.kill('SIGKILL'), 45 * 60_000);
      let out = ''; let err = '';
      child.stdout.on('data', (d: Buffer) => { if (onOut) onOut(String(d)); else out += d; });
      child.stderr.on('data', (d: Buffer) => { err = `${err}${d}`.slice(-600); });
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(out);
        else reject(new Error(err.trim().split('\n').pop() || 'The film could not be processed'));
      });
    });
  }
}
