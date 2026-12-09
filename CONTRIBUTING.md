# Contributing

Thanks for helping. Bug reports, fixes and focused features are all welcome.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Keep pull requests focused: one change per PR. Every option and file should earn its place.

## Development

Requires Node.js 22.12 or newer (`.nvmrc` pins 22).

```bash
npm ci                               # installs dependencies and builds dist/ (`prepare` runs `npm run build`)
npm run dev -- --help                # run the CLI from source with tsx, no build needed
npx vitest                           # tests in watch mode while you work
npx vitest run test/plan.test.ts     # one test file
npx vitest run -t "dry run"          # tests whose name matches
npm run format                       # fix formatting (run it before check)
npm run check                        # typecheck, eslint, prettier check, tests with coverage thresholds
```

`npm run check` stops at the first failing step, so run `npm run format` first. `dist/` is only rebuilt by `npm run build`; `npm run dev` always runs your current source.

Try a change end to end without spending anything or needing a Chatbase account. This reads the Chatbase YouTube channel's RSS feed and prints the plan:

```bash
npm run dev -- -c examples/e2e-export.yaml sync --dry-run --pretty
CHATBASE_AGENT_ID=x npm run dev -- -c examples/chatbase-youtube.yaml validate
```

Never run a sync without `--dry-run` unless you mean to spend Apify credit and write to an agent.

## Project layout

```
src/
  cli.ts             CLI entry point: flags, wiring of provider + sink per job, exit codes
  sync.ts            The sync engine for one job: discover, guard, transcribe, format, diff, apply
  budget.ts          Worst-case spend estimate, checked before every paid Apify run
  state.ts           Skip cache: videos that were paid for but unusable (no captions, filtered)
  report.ts          report.json and the Markdown summary (stdout and GitHub step summary)
  types.ts           Shared types and YouTube video ID / URL parsing
  version.ts         Version from package.json
  config/            YAML loading, ${VAR} substitution, zod schema with every default
  discover/          Free YouTube discovery: handle → channel ID, RSS feed, playlist listing
  providers/         Transcript providers (Apify Actor over the REST API)
  format/            Transcript → timestamped Markdown, split to fit Chatbase's size limit
  plan/              Pure logic: source naming (state in names), filters, diff → operations
  sinks/             Destinations: Chatbase REST API, export files; the Sink interface
  util/              Exit codes and errors, HTTP retry and rate limiting, redacting logger
test/                Vitest tests; test/fixtures holds recorded real API responses
examples/            Example configs and GitHub workflows linked from the README
deploy/              Docker entrypoint and systemd units
action.yml           The GitHub Action (builds from source at the pinned ref, then runs `sync`)
```

Two design points worth knowing before you change anything:

- **State lives in source names.** Each Chatbase source is named `YT·<videoId>·<hash8>·[pN·]<title>` (`src/plan/naming.ts`). The hash covers the formatted content and `FORMAT_VERSION`, so the connector needs no database. If you change the output layout in `src/format/markdown.ts`, bump `FORMAT_VERSION` so the next `--full` run rewrites every source once.
- **Safety checks run before spend.** In `src/sync.ts` the exclusion delete cap and the budget estimate run before the first Apify call; a cap reached later only holds back deletions. Pruning is skipped whenever a listing may be incomplete. Keep that order.

## Tests

Tests never touch real APIs. They inject fakes instead:

- `fetchFn` parameters (every HTTP client takes one) receive a fake `fetch`; see `fakeFetch` in `test/rest-sink.test.ts`.
- `syncJob` takes a `TranscriptProvider`; tests use a `FakeProvider` that answers from `test/fixtures/actor-items.json` (real Apify Actor output) and a fake RSS feed from `test/fixtures/chatbase-feed.xml`.
- The export sink writes to a temporary directory, so `test/sync.test.ts` runs the whole pipeline end to end.

If you change how an API is called, add or update a fixture-backed test. Coverage thresholds (in `vitest.config.ts`) apply to `src/plan`, `src/format` and `src/sinks`.

## Adding a sink

1. Implement the `Sink` interface from `src/sinks/types.ts` in `src/sinks/<name>.ts`. `list()` must return only sources this connector wrote, with the video ID, hash and part decoded, because the diff relies on it.
2. Add the name to the `sink` enum in `src/config/schema.ts` and any settings it needs.
3. Construct it in `makeSink` in `src/cli.ts` (and add a `doctor` check if it has credentials).
4. Add tests with a fake `fetchFn`, and document it in `docs/configuration.md` and the README.

## Adding a transcript provider

1. Implement `TranscriptProvider` (`transcribe(urls, opts)`, declared in `src/sync.ts`) and return `TranscribeResult` from `src/providers/apify.ts`: transcripts plus failures with a code. Use `NO_CAPTIONS_AVAILABLE` for videos without captions, so they go to the skip cache and AI fallback.
2. `transcribe` must also accept a channel's uploads playlist or a playlist URL with `opts.maxResults`, because `--full` lists videos through the provider.
3. Give it a `check()` that spends nothing and proves the credentials: `doctor` and every `sync --dry-run` call it.
4. Add a `provider` setting to `src/config/schema.ts` (today only Apify's `actorId` / `actorBuild` exist), choose the provider from it in `makeProvider` in `src/cli.ts` (typed as `TranscriptProvider & { check(): Promise<{ user: string; actor: string }> }`), and make the `doctor` label there provider-neutral.
5. Keep `budget.ts` estimates honest for its pricing, and add fake-`fetchFn` tests as for a sink.

## Pull requests

- Work on a branch and open a pull request against `main`; `main` only changes through merged PRs.
- Title the PR (it becomes the squash-merge commit) in [Conventional Commits](https://www.conventionalcommits.org/) form: `fix: …`, `feat: …`, `docs: …`, `chore: …`, `test: …`. Add `!` for a breaking change (`feat!: …`).
- Add or update tests for behaviour changes.
- Update `README.md` / `docs/configuration.md` when you change user-facing behaviour.
- For user-facing changes, add a line under **Unreleased** in `CHANGELOG.md`, in the matching section: Security, Fixed, Changed, Added or Removed. Tests, CI and refactors need none.
- CI must be green: on Node 22 and 24 it runs `npm run check`, `npm run build` and the `validate` command above, and it also builds the Docker image.

## Releases

Versions follow [Semantic Versioning](https://semver.org/). While the version is 0.x, a breaking change bumps the minor version; anything else bumps the patch. Breaking means: a removed or renamed config option or Action input, a changed exit-code meaning, a raised minimum Node version, a changed `report.json` schema, or a command that now rejects input it used to accept.

1. On a branch, move the **Unreleased** entries in `CHANGELOG.md` under a new `## [X.Y.Z] - YYYY-MM-DD` heading, and leave **Unreleased** empty.
2. `npm version X.Y.Z --no-git-tag-version` (updates `package.json` and `package-lock.json`; the CLI reads its version from there).
3. `npm run check`, then open a PR titled `chore: release vX.Y.Z` and merge it when CI is green.
4. Tag the merge commit on `main` and push the tag: `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`.

The tag starts `.github/workflows/release.yml`. It fails early if the tag does not match `package.json` or has no CHANGELOG section, then publishes the Docker image to GHCR (`X.Y.Z`, `X` and `latest`), creates the GitHub Release with that CHANGELOG section as its notes, and moves `v1` (the tag the Action examples pin, 0.x included) to the release. A pre-release tag such as `v1.0.0-rc.1` gets only its own image tag, a GitHub pre-release, and leaves `v1` and `latest` alone.

`examples/workflows` is not scanned by Dependabot: bump its actions when a github-actions PR lands. Third-party actions in `release.yml` and `action.yml` are pinned to commit SHAs with a `# vX.Y.Z` comment; resolve a new SHA with `gh api repos/<owner>/<repo>/commits/<tag> --jq .sha`, never by hand.

By contributing you agree that your contributions are licensed under the MIT License.
