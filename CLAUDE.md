# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

TypeScript (ESM, Node ≥ 22.12) CLI that syncs YouTube transcripts into a Chatbase agent's text sources, or into upload-ready files (export mode). User docs: `README.md`, `docs/configuration.md`. Contributor guide with the full layout and extension recipes (new sink, new provider): `CONTRIBUTING.md`.

## Commands

```bash
npm ci                        # install; `prepare` also builds dist/
npm run check                 # typecheck, eslint, prettier --check, vitest with coverage thresholds (CI also builds, runs validate and builds the Docker image)
npx vitest run test/plan.test.ts          # one test file
npx vitest run -t "name of the test"      # one test by name
npm run dev -- -c examples/e2e-export.yaml sync --dry-run --pretty   # run from source, no build
npm run build                 # tsc -p tsconfig.build.json → dist/
```

Safe end-to-end smoke test (reads a public RSS feed, spends nothing, needs no keys): `node dist/cli.js -c examples/e2e-export.yaml sync --dry-run --pretty`. Never run `sync` without `--dry-run` unless asked: it spends Apify credit and writes to a real agent. A local `.env` may hold real credentials; it is gitignored.

Coverage thresholds (`vitest.config.ts`) apply only to `src/plan` (90%), `src/format` (90%) and `src/sinks` (80%).

## Architecture

Pipeline per job (`syncJob` in `src/sync.ts`): discover → filter/exclude → budget guard → transcribe (Apify) → format to Markdown → diff against the sink → apply ops → report.

- **No database; state lives in source names.** `src/plan/naming.ts` encodes `YT·<videoId>·<hash8>·[pN·]<title>` (≤ 100 UTF-16 units). `hash8` covers the formatted content plus `FORMAT_VERSION` (`src/format/markdown.ts`), so bumping `FORMAT_VERSION` makes every video look changed and get rewritten on the next `--full` run. The connector only touches sources with the `YT·` prefix.
- **Safety before spend.** In `sync.ts`, every check that can stop a run (exclusion delete cap, worst-case spend from `src/budget.ts`) runs before the first paid Apify call. A cap reached after paid work holds back only deletions, never throws the paid work away. Pruning is skipped whenever any source listing failed or was truncated. Keep this ordering when editing `sync.ts`.
- **Discovery tiers.** Daily `sync` uses free YouTube RSS (newest 15 per channel) and playlist pages (`src/discover/`). `--full` lists every upload through the transcript provider (`TranscriptProvider.transcribe` also accepts a channel uploads/playlist URL with `maxResults`).
- **Skip cache** (`src/state.ts`): videos that were paid for but unusable (no captions, filtered out after fetch) are remembered on disk so daily runs cost $0; re-checked after `recheckSkippedAfterDays`. The fingerprint (`skipFingerprint`) changes when settings that would change the outcome change.
- **Sinks** (`src/sinks/`): `ChatbaseRestSink` (API v2, Basic plan or higher) and `ExportSink` (files + `manifest.json` + `CHANGES.txt`). Both implement `Sink`; `list()` must return only connector-owned sources with id/hash/part decoded, because `planOps` (`src/plan/diff.ts`, pure) relies on it.
- **Wiring** is in `src/cli.ts` (`makeSink`, `makeProvider`, `doctor`). Config is YAML with `${VAR}` interpolation and a strict zod schema that rejects unknown keys and holds every default (`src/config/`).
- **Errors and exit codes** (`src/util/errors.ts`): throw `UserError(message, ExitCode.X)` for anything the user should see verbatim; exit codes 0–5 are documented in the README troubleshooting table and are part of the public contract. Secrets passed to `registerSecret` are redacted from logs (`src/util/log.ts`).
- **HTTP** goes through `src/util/http.ts` (retry, rate limit). Every client takes an injectable `fetchFn`.

## Tests

Tests never hit real APIs. Inject a fake `fetchFn` (see `fakeFetch` in `test/rest-sink.test.ts`) or a fake `TranscriptProvider` backed by `test/fixtures/actor-items.json` (real Actor output). `test/sync.test.ts` runs the whole pipeline through the export sink in a temp dir. If an API call shape changes, update the fixture-backed test.

## Conventions

- Work on a branch and open a PR against `main`; `main` changes only through merged PRs. PR titles and commits use Conventional Commits (`fix:`, `feat:`, `docs:`, `chore:`, `test:`; `!` for breaking), because the PR title becomes the squash-merge commit. Never merge PRs or push tags without the user's go-ahead.
- Every user-facing behaviour change updates `README.md` / `docs/configuration.md` in the same PR and adds a line under **Unreleased** in `CHANGELOG.md` (Keep a Changelog sections: Security, Fixed, Changed, Added, Removed). What counts as breaking is defined in `CONTRIBUTING.md` → "Releases".
- Non-idempotent POSTs (starting a paid Apify run, creating a Chatbase source) are retried only on 429 (`isRateLimited`), never on 5xx or network errors: the first request may have succeeded.
- Anything written to `report.json`, the step summary or stdout goes through `redact()` (`src/util/log.ts`), like the logs.
- Third-party actions in `release.yml` and `action.yml` are pinned to commit SHAs with a `# vX.Y.Z` comment; resolve SHAs with `gh api repos/<owner>/<repo>/commits/<tag> --jq .sha`. Dependabot does not scan `examples/workflows`.
- Releases: run the `/release` skill (`.claude/skills/release/SKILL.md`), which follows `CONTRIBUTING.md` → "Releases". A `vX.Y.Z` tag triggers `.github/workflows/release.yml`: it checks the tag against `package.json` and `CHANGELOG.md`, publishes the GHCR image, creates the GitHub Release and moves `v1` (the tag Action users and the README's `npx …#v1` pin). `action.yml` builds from source at that ref.
