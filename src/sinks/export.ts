// Export sink for Chatbase plans without API access (Free, Hobby).
// Writes one .txt per video, manifest.json (this sink's state, the equivalent of the source
// names in the REST sink) and CHANGES.txt (what to upload or delete, for this run only).
// The user uploads the files under Build → Data Sources → Add files; re-runs only touch changed files.

import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { OwnedSource } from '../types.js';
import { ExitCode, UserError } from '../util/errors.js';
import type { Sink, SourceMeta } from './types.js';

interface ManifestEntry {
  videoId: string;
  part: number;
  hash: string;
  title: string;
  url: string;
  file: string;
  bytes: number;
}

interface Manifest {
  version: 1;
  entries: Record<string, ManifestEntry>;
}

const key = (videoId: string, part: number): string => (part > 1 ? `${videoId}.p${part}` : videoId);

export class ExportSink implements Sink {
  readonly kind = 'export' as const;
  private manifest: Manifest = { version: 1, entries: {} };
  private loaded = false;
  private readonly changed: { file: string; title: string; updated: boolean }[] = [];
  private readonly removed: { file: string; title: string }[] = [];

  constructor(private readonly dir: string) {}

  private manifestPath(): string {
    return join(this.dir, 'manifest.json');
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    try {
      this.manifest = JSON.parse(await readFile(this.manifestPath(), 'utf8')) as Manifest;
    } catch (e) {
      // Only a missing file means "start fresh"; resetting a corrupt one would re-pay for every video.
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new UserError(
          `${this.manifestPath()} is unreadable (${(e as Error).message}). Restore it, or delete it to rebuild every video (paid).`,
          ExitCode.ConfigInvalid,
        );
      }
      // Without the manifest, files already exported (and uploaded) would be paid for and listed again.
      const files = await readdir(this.dir).catch(() => [] as string[]);
      if (files.some((f) => f.endsWith('.txt') && f !== 'CHANGES.txt')) {
        throw new UserError(
          `${this.manifestPath()} is missing, but ${this.dir} already holds exported files. Restore manifest.json (for example from git history). To start over, delete this folder and the uploaded files in Chatbase; the next run pays again.`,
          ExitCode.ConfigInvalid,
        );
      }
    }
    this.loaded = true;
  }

  async list(): Promise<OwnedSource[]> {
    await this.load();
    return Object.values(this.manifest.entries).map((e) => ({
      sourceId: e.file,
      videoId: e.videoId,
      hash: e.hash,
      part: e.part,
      name: e.title,
      size: e.bytes,
    }));
  }

  private async write(videoId: string, content: string, meta: SourceMeta, updated: boolean): Promise<void> {
    const file = `${key(videoId, meta.part)}.txt`;
    await mkdir(this.dir, { recursive: true }); // here, not in load(), so a dry run writes nothing
    await writeFile(join(this.dir, file), content, 'utf8');
    this.manifest.entries[key(videoId, meta.part)] = {
      videoId,
      part: meta.part,
      hash: meta.hash,
      title: meta.title,
      url: meta.url,
      file,
      bytes: Buffer.byteLength(content, 'utf8'),
    };
    this.changed.push({ file, title: meta.title, updated });
  }

  async create(videoId: string, _name: string, content: string, meta: SourceMeta): Promise<void> {
    await this.load();
    await this.write(videoId, content, meta, false);
  }

  async update(existing: OwnedSource, _name: string, content: string, meta: SourceMeta): Promise<void> {
    await this.load();
    await this.write(existing.videoId, content, meta, true);
  }

  async remove(existing: OwnedSource): Promise<void> {
    await this.load();
    await rm(join(this.dir, existing.sourceId), { force: true });
    const gone = key(existing.videoId, existing.part);
    this.manifest.entries = Object.fromEntries(Object.entries(this.manifest.entries).filter(([k]) => k !== gone));
    this.removed.push({ file: existing.sourceId, title: existing.name });
  }

  async textBytesUsed(): Promise<number | undefined> {
    await this.load();
    return Object.values(this.manifest.entries).reduce((a, e) => a + e.bytes, 0);
  }

  async finish(): Promise<void> {
    await this.load();
    await mkdir(this.dir, { recursive: true });
    // Write then rename, so a crash mid-write cannot truncate the manifest.
    const tmp = `${this.manifestPath()}.tmp`;
    await writeFile(tmp, JSON.stringify(this.manifest, null, 2) + '\n', 'utf8');
    await rename(tmp, this.manifestPath());
    await writeFile(
      join(this.dir, 'CHANGES.txt'),
      changesText(this.changed, this.removed, new Date().toISOString().slice(0, 10)),
      'utf8',
    );
  }
}

/** CHANGES.txt: what to do in Chatbase after this run, deletions first (they free room). */
export function changesText(
  changed: { file: string; title: string; updated: boolean }[],
  removed: { file: string; title: string }[],
  date: string,
): string {
  const old = changed.filter((c) => c.updated).map((c) => ({ ...c, title: `${c.title} (old version)` }));
  const deletions = [...removed, ...old];
  const lines = [`Changes from the run on ${date}, to do in Chatbase under Build → Data Sources.`, ''];
  if (!deletions.length && !changed.length) lines.push('Nothing to do this time.');
  let step = 1;
  if (deletions.length) {
    lines.push(
      `${step++}. Delete these files in Chatbase:`,
      ...deletions.map((f) => `   - ${f.file}   ${f.title}`),
      '',
    );
  }
  if (changed.length) {
    lines.push(
      `${step}. Upload these files from this folder:`,
      ...changed.map((f) => `   + ${f.file}   ${f.title}${f.updated ? ' (new version)' : ''}`),
    );
  }
  return lines.join('\n').trimEnd() + '\n';
}
