# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.1] - 2026-12-09

### Fixed

- Docs and messages use Chatbase's current plans and menus: the API needs the Basic plan or higher (Standard no longer exists), paid plans hold 40 MB per agent, and files go under **Build → Data Sources → Add files**.

## [0.3.0] - 2026-12-09

### Changed

- **Breaking:** Node.js 22.12 or newer is required (was 22.0), as the updated CLI and test dependencies need it.
- **Breaking:** commands reject unexpected extra arguments (`validate extra`) instead of ignoring them.
- Dependencies: commander 15, zod 4 and fast-xml-parser 5. The resolved config and the sync plan are unchanged.
- Config errors use zod 4's wording, and a source with a wrong or extra key now says it needs exactly one of `channel`, `playlist` or `video`.
- A channel handle that does not exist is a config error (exit 2) that says what to check, instead of a raw `HTTP 404`. A playlist source must be a playlist URL or ID; a video URL is rejected by `validate`.
- `sync --dry-run` exits 4 when a source could not be listed (it exited 0), checks the Apify token when `APIFY_TOKEN` is set, says in the summary that nothing was spent, and no longer creates the export folder.
- `CHANGES.txt` (export mode) lists each video's title, puts deletions first (including the old copy of a changed video) and says when there is nothing to do.
- Export mode stops (exit 2) when `manifest.json` is missing but the folder already holds exported files, instead of paying again and listing them all as new.
- The Docker container checks the config at startup and stops with the error, instead of failing at the first scheduled run. `TZ` sets the schedules' time zone.
- Error messages say what to do next: every unset environment variable at once, the job names for a wrong `--job`, the reason a config file cannot be read, and `sink: export` when `CHATBASE_API_KEY` is missing. `init` prints the next steps and `--help` lists the environment variables and exit codes.
- The GitHub Action logs readable lines instead of JSON. The example workflows accept `CHATBASE_AGENT_ID` as a secret too, and the export workflow has a **Plan only** option and puts `CHANGES.txt` in its commit message.

## [0.2.0] - 2026-12-09

### Security

- `report.json`, the GitHub step summary and `doctor` output now mask registered secrets and token patterns, as logs already did.
- Video IDs returned by the Actor are validated, so a malformed ID can't write files outside `exportDir`.

### Fixed

- `sync --full` now exits 5 when Apify rejects the token, or 2 when a source can't be resolved, instead of 4. Videos from the other sources are still synced.
- Videos held back by `budget.maxNewVideosPerRun` are listed in the report as `skipped`, so a backlog is visible.
- A long `Retry-After` from an API is capped at the retry backoff limit (30 s), so a run cannot stall for an hour.
- `--log-level` rejects unknown values instead of silently logging everything.
- Starting an Apify run is no longer retried on 5xx or network errors, so a lost response can't start and bill a second run.
- A long multi-part video whose upload was interrupted is now finished by the next daily run, not only by `sync --full`.
- In a full listing, items without a usable ID now count toward `maxVideos`, so a truncated listing is never mistaken for complete and pruned.
- In daily runs, one channel feed failing (for example a 404) no longer aborts the job: that source is skipped and the run exits 4.
- In export mode, deleted videos show their title in the report instead of only the ID.
- Export mode no longer resets a corrupt `manifest.json` and pays to re-transcribe every video; it stops with exit 2. The manifest is now written atomically.
- `validate` now rejects malformed `video:` sources that `sync` would reject later.
- The Docker Compose file no longer overrides `SCHEDULE` / `FULL_SCHEDULE` set in `.env`.
- The Docker image no longer starts a scheduled sync while the previous one is still running; it logs "previous sync still running, skipped".
- The example config no longer turns on paid AI fallback by default, matching the docs and `init`.
- Moving the major tag no longer starts a second release that rebuilds and pushes the `:latest` image.
- README and docs/configuration.md corrections: credentials and channel setup before `doctor`, loading every existing video in export mode, updating the Docker image, removing everything the connector added, failed-video retries, the playlist limit, budget timing, exit codes, `${VAR}` for text keys only, list merging, relative paths, Shorts detection and the `--full` budget count.

### Changed

- Node.js 22 or newer is required; Node.js 20 is end of life.
- The GitHub Action uses `actions/setup-node` v7, pinned to a commit SHA, so users no longer see the "Node.js 20 is deprecated" warning.
- Apify runs are started with a `timeout` equal to the CLI's wait deadline (1 hour), so a run the CLI gives up on stops billing.
- Dataset read errors now include the Apify run ID.
- The `npx` quick start is pinned to the `v1` release instead of the latest commit on `main`.
- Clearer `--full` and `doctor` help text; the job-name error says a name cannot start with a dash.
- The example workflows use actions/checkout@v7, actions/cache@v6 and actions/upload-artifact@v7; the release workflow pins its actions to commit SHAs and moves to the latest docker action majors.
- Releases are automated: a `vX.Y.Z` tag is checked against `package.json` and this changelog, then the image, the GitHub Release (notes from this file) and the `v1` tag follow.
- Security reports can also be sent by email, and only the latest release gets security fixes; conduct reports go by email only.

### Added

- A warning when `budget.storageLimitMb` is set but the storage used can't be read, so the limit isn't enforced that run.
- The export example workflow has a **Full re-check** option to export the whole back catalogue.
- The daily example workflow has an `allow-mass-delete` option for manual runs.

## [0.1.1] - 2026-10-05

### Fixed

- `${VAR}` inside a YAML comment no longer fails the config; only values are interpolated.
- A rejected Apify token now exits with code 5 (auth or plan) and a clear message, instead of 1.
- The run summary table has a Skipped column, and lists videos held back by the storage limit.

### Changed

- Docs: README rewritten around prerequisites, a setup chooser, working quick starts (including the first full backfill run) and a troubleshooting table; complete annotated example in `docs/configuration.md`; contributor guide with a project map and how to add a sink or provider.

## [0.1.0] - 2026-10-05

### Added

- `sync` keeps a Chatbase agent trained on YouTube channels, playlists or single videos. Each video becomes one text source with a timestamped `[watch](…?t=)` link about every minute, and chapters become section headings.
- Incremental mode: free discovery (channel RSS, full playlist listing) that transcribes only new videos.
- Full mode (`--full`): lists every upload, including Shorts and live recordings, updates changed transcripts and, with `prune: true`, removes videos deleted from YouTube.
- `exclude` for videos and whole playlists, plus title, date, Shorts and duration filters.
- Two sinks: the Chatbase API (`rest`, Standard plan and up) and `export` files for Free and Hobby.
- Safety: worst-case spend estimate before any Apify run, a storage limit, a delete cap, a skip cache for unusable videos, `--dry-run` and `doctor`.
- GitHub Action, Docker image (scheduled or `--once`), systemd units, JSON run report and GitHub step summary.

[Unreleased]: https://github.com/yel-hadd/chatbase-youtube-connector/compare/v0.3.1...HEAD
[0.3.1]: https://github.com/yel-hadd/chatbase-youtube-connector/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/yel-hadd/chatbase-youtube-connector/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/yel-hadd/chatbase-youtube-connector/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/yel-hadd/chatbase-youtube-connector/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/yel-hadd/chatbase-youtube-connector/releases/tag/v0.1.0
