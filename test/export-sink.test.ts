import { describe, expect, it } from 'vitest';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExportSink, changesText } from '../src/sinks/export.js';

describe('ExportSink', () => {
  it('refuses a corrupt manifest instead of starting over', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'export-sink-'));
    await writeFile(join(dir, 'manifest.json'), '{"version":1,"entr', 'utf8');
    await expect(new ExportSink(dir).list()).rejects.toMatchObject({ exitCode: 2 });
  });
  it('starts empty when there is no manifest', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'export-sink-'));
    expect(await new ExportSink(dir).list()).toEqual([]);
  });
  it('refuses to start over when exported files exist but manifest.json is gone', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'export-sink-'));
    await writeFile(join(dir, 'tM3wpoieYTc.txt'), 'x', 'utf8');
    await expect(new ExportSink(dir).list()).rejects.toMatchObject({
      exitCode: 2,
      message: expect.stringMatching(/manifest.json is missing/),
    });
  });
  it('writes nothing until there is something to write (dry runs)', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'export-sink-')), 'job');
    await new ExportSink(dir).list();
    await expect(readdir(dir)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('CHANGES.txt', () => {
  it('says when there is nothing to do', () => {
    expect(changesText([], [], '2026-12-09')).toContain('Nothing to do this time.');
  });
  it('lists deletions first, with titles, and the old copy of an updated file', () => {
    const text = changesText(
      [
        { file: 'aaaaaaaaaaa.txt', title: 'New video', updated: false },
        { file: 'bbbbbbbbbbb.txt', title: 'Changed video', updated: true },
      ],
      [{ file: 'ccccccccccc.txt', title: 'Removed video' }],
      '2026-12-09',
    );
    expect(text).toBe(
      [
        'Changes from the run on 2026-12-09, to do in Chatbase under Build → Data Sources.',
        '',
        '1. Delete these files in Chatbase:',
        '   - ccccccccccc.txt   Removed video',
        '   - bbbbbbbbbbb.txt   Changed video (old version)',
        '',
        '2. Upload these files from this folder:',
        '   + aaaaaaaaaaa.txt   New video',
        '   + bbbbbbbbbbb.txt   Changed video (new version)',
        '',
      ].join('\n'),
    );
  });
});
