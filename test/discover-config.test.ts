import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseFeed, playlistIdOf, resolveChannelId } from '../src/discover/youtube.js';
import { parseConfig, interpolateEnv } from '../src/config/load.js';
import { excludeReason } from '../src/plan/filters.js';
import { ExitCode } from '../src/util/errors.js';

const feed = readFileSync(new URL('./fixtures/chatbase-feed.xml', import.meta.url), 'utf8');

describe('parseFeed', () => {
  it('reads the real Chatbase channel feed', () => {
    const refs = parseFeed(feed);
    expect(refs).toHaveLength(15);
    expect(refs[0]).toMatchObject({ id: '5-zlK6vI2Q8', publishedAt: '2026-09-04', isShort: false });
    expect(refs.find((r) => r.id === 'VG1h2Rvcrow')?.isShort).toBe(true);
  });
});

describe('youtube helpers', () => {
  it('extracts playlist ids from URLs', () => {
    expect(playlistIdOf('https://www.youtube.com/playlist?list=PL123')).toBe('PL123');
    expect(playlistIdOf('PL123')).toBe('PL123');
  });
  it('accepts a channel id without a network call', async () => {
    expect(await resolveChannelId('UCpVc2Oc61kcUfBuz9lzP4MA')).toBe('UCpVc2Oc61kcUfBuz9lzP4MA');
  });
  it('resolves a handle from the canonical link', async () => {
    const fakeFetch = (async () =>
      new Response(
        '<link rel="canonical" href="https://www.youtube.com/channel/UCpVc2Oc61kcUfBuz9lzP4MA">',
      )) as typeof fetch;
    expect(await resolveChannelId('@chatbase_', fakeFetch)).toBe('UCpVc2Oc61kcUfBuz9lzP4MA');
  });
  it('reports an unknown handle as a config error (exit 2) that says what to fix', async () => {
    const notFound = (async () => new Response('', { status: 404 })) as typeof fetch;
    await expect(resolveChannelId('@YourChannel', notFound)).rejects.toMatchObject({
      exitCode: ExitCode.ConfigInvalid,
      message: expect.stringMatching(/could not resolve YouTube channel "@YourChannel".*Check the handle/),
    });
  });
});

const base = `version: 1
jobs:
  - name: academy
    agentId: \${AGENT}
    sources:
      - channel: "@chatbase_"
`;

describe('config', () => {
  it('interpolates env vars and applies defaults', () => {
    const [job] = parseConfig(base, { AGENT: 'agent-1' });
    expect(job!.agentId).toBe('agent-1');
    expect(job!.segmentSeconds).toBe(60);
    expect(job!.budget.maxUsdPerRun).toBe(5);
    expect(job!.sink).toBe('rest');
  });
  it('ignores ${VAR} inside YAML comments', () => {
    const [job] = parseConfig(base.replace('    sources:', '    # agentId: ${NOT_SET}\n    sources:'), { AGENT: 'a' });
    expect(job!.agentId).toBe('a');
  });
  it('fails loudly on a missing env var', () => {
    for (const env of [{}, { NOPE: '' }]) {
      expect(() => interpolateEnv('${NOPE}', env)).toThrow(
        expect.objectContaining({ exitCode: ExitCode.ConfigInvalid }),
      );
    }
    expect(() => interpolateEnv('${A} ${B} ${A}', {})).toThrow(/variable A, B are referenced/);
  });
  it('rejects a malformed video source', () => {
    expect(() =>
      parseConfig(base.replace('      - channel: "@chatbase_"', '      - video: "https://youtu.be/typo"'), {
        AGENT: 'a',
      }),
    ).toThrow(/not a YouTube video/);
  });
  it('rejects a video URL given as a playlist', () => {
    expect(() =>
      parseConfig(
        base.replace(
          '      - channel: "@chatbase_"',
          '      - playlist: "https://www.youtube.com/watch?v=tM3wpoieYTc"',
        ),
        { AGENT: 'a' },
      ),
    ).toThrow(/not a YouTube playlist/);
  });
  it('requires agentId for the rest sink', () => {
    expect(() => parseConfig(base.replace('    agentId: ${AGENT}\n', ''), {})).toThrow(/agentId is required/);
  });
  it('allows export without agentId', () => {
    const [job] = parseConfig(base.replace('    agentId: ${AGENT}\n', '    sink: export\n'), {});
    expect(job!.sink).toBe('export');
  });
  it('rejects unknown keys and bad regexes', () => {
    expect(() => parseConfig(base + 'extra: 1\n', { AGENT: 'a' })).toThrow(/invalid/);
    expect(() =>
      parseConfig(base.replace('    sources:', '    filters: { titleInclude: ["("] }\n    sources:'), { AGENT: 'a' }),
    ).toThrow(/regular expression/);
  });
  it('merges nested defaults per job', () => {
    const cfg = `version: 1
defaults:
  budget: { maxUsdPerRun: 9 }
jobs:
  - name: a
    agentId: x
    budget: { maxNewVideosPerRun: 3 }
    sources: [{ video: "tM3wpoieYTc" }]
`;
    const [job] = parseConfig(cfg, {});
    expect(job!.budget).toMatchObject({ maxUsdPerRun: 9, maxNewVideosPerRun: 3 });
  });
  it('fills every built-in default when the config sets none, so the spend guard is never off', () => {
    const [job] = parseConfig(
      `version: 1
jobs:
  - name: a
    agentId: x
    sources: [{ video: "tM3wpoieYTc" }]
`,
      {},
    );
    expect(job!.budget).toEqual({ maxUsdPerRun: 5, maxNewVideosPerRun: 200, maxDeletesPerRun: 10 });
    expect(job!.aiFallback).toMatchObject({ enabled: false, maxMinutesPerRun: 60, skipLongerThanMin: 90 });
    expect(job!.pricing).toEqual({ transcriptUsd: 0.001, aiMinuteUsd: 0.012 });
    expect(job!.filters).toEqual({ titleInclude: [], titleExclude: [] });
    expect(job!).toMatchObject({ languages: ['en'], minDurationSec: 60, maxVideos: 500, prune: false });
  });
  it('lets a job inherit top-level defaults instead of built-in ones', () => {
    const [job] = parseConfig(
      `version: 1
defaults:
  languages: [de]
  minDurationSec: 0
  prune: true
  budget: { maxUsdPerRun: 9 }
jobs:
  - name: a
    agentId: x
    sources: [{ video: "tM3wpoieYTc" }]
`,
      {},
    );
    expect(job!).toMatchObject({ languages: ['de'], minDurationSec: 0, prune: true });
    expect(job!.budget.maxUsdPerRun).toBe(9);
  });
});

describe('filters', () => {
  const [job] = parseConfig(base, { AGENT: 'a' });
  it('drops shorts, short videos and excluded titles', () => {
    expect(excludeReason({ isShort: true }, job!)).toBe('short');
    expect(excludeReason({ title: 'Teaser #shorts' }, job!)).toBe('short');
    expect(excludeReason({ durationSec: 30 }, job!)).toBe('too-short');
    expect(excludeReason({ title: 'Full tutorial', durationSec: 600 }, job!)).toBeUndefined();
  });
});
