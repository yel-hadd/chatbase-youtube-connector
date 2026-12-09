import { describe, expect, it } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExportSink } from '../src/sinks/export.js';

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
});
