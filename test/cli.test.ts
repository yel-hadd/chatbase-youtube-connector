import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cli = (args: string[], env: NodeJS.ProcessEnv = process.env) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], { env, encoding: 'utf8' });

describe('cli exit codes', () => {
  it('exits 2 when the config file is missing', () => {
    expect(cli(['-c', 'test/fixtures/does-not-exist.yaml', 'validate']).status).toBe(2);
  });
  it('records a job that cannot start and exits with its code', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-'));
    const config = join(dir, 'c.yaml');
    writeFileSync(
      config,
      'version: 1\njobs:\n  - name: a\n    sink: rest\n    agentId: x\n    sources:\n      - video: dQw4w9WgXcQ\n',
    );
    const r = cli(['-c', config, 'sync', '--dry-run', '--report', join(dir, 'r.json')], {
      ...process.env,
      CHATBASE_API_KEY: '',
    });
    expect(r.status).toBe(5);
    const report = JSON.parse(readFileSync(join(dir, 'r.json'), 'utf8')) as { jobs: { aborted?: string }[] };
    expect(report.jobs[0]!.aborted).toMatch(/CHATBASE_API_KEY/);
  });
});
