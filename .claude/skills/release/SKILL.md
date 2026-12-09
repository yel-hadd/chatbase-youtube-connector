---
name: release
description: Cut a release of chatbase-youtube-sync (version bump, CHANGELOG, release PR, tag). Use when the user asks to release, publish or tag a new version.
disable-model-invocation: true
argument-hint: '[X.Y.Z, or patch | minor]'
---

# Release chatbase-youtube-sync

Follow the protocol in `CONTRIBUTING.md` → "Releases"; this skill only runs it in order. Stop and ask before every step marked **(ask)**: it is public and hard to undo.

## 1. Pick the version

- Read `## [Unreleased]` in `CHANGELOG.md`. Empty → stop: nothing to release.
- Read the current version from `package.json` and the latest `vX.Y.Z` tag (`git tag -l 'v*.*.*' --sort=-v:refname | head -1`); they must agree.
- Use `$ARGUMENTS` if given. Otherwise propose one: while 0.x, a breaking change (removed option or input, changed exit-code meaning, dropped Node version, changed report schema) bumps the minor, anything else the patch. Say which entry drove the choice.

## 2. Prepare on a branch

```bash
git switch main && git pull --ff-only
git switch -c release/vX.Y.Z
npm version X.Y.Z --no-git-tag-version
```

- In `CHANGELOG.md`, insert `## [X.Y.Z] - <today, YYYY-MM-DD>` right under `## [Unreleased]`, so every Unreleased entry moves into it and Unreleased is left empty.
- Re-read the section as a user: one line per change, plain words, sections in the order Security, Fixed, Changed, Added, Removed; breaking changes say so.
- `npm run check && npm run build`, then the free smoke test `node dist/cli.js -c examples/e2e-export.yaml sync --dry-run --pretty --report "$TMPDIR/r.json"`.
- `node dist/cli.js --version` prints X.Y.Z.

## 3. Release PR

- Commit `chore: release vX.Y.Z` (only `package.json`, `package-lock.json`, `CHANGELOG.md`).
- **(ask)** `git push -u origin release/vX.Y.Z` and `gh pr create --title "chore: release vX.Y.Z" --body-file <the CHANGELOG section>`.
- Wait for CI with `gh pr checks --watch`. Never merge it yourself: the maintainer merges.

## 4. Tag

After the PR is merged:

```bash
git switch main && git pull --ff-only
git log -1 --format=%s   # must be the release commit
```

- **(ask)** `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`.
- Watch it: `gh run watch $(gh run list --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId')`.
- Check the result: `gh release view vX.Y.Z`, `git ls-remote --tags origin v1` points at the release commit, and the image `ghcr.io/yel-hadd/chatbase-youtube-connector:X.Y.Z` exists.

## If the release workflow fails

- **verify** failed (tag ≠ `package.json`, or no CHANGELOG section): nothing was published. **(ask)** delete the tag (`git push origin :refs/tags/vX.Y.Z && git tag -d vX.Y.Z`), fix it in a PR, and tag again.
- **image** or **github-release** failed after publishing: never re-use or move a published `vX.Y.Z`. Fix forward with a patch release.
