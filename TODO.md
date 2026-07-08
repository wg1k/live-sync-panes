# Roadmap to a Professional Release

Tracking what's left to take `live-sync-panes` from "works, privately" to a
properly versioned, publicly installable plugin.

## Versioning

- [ ] Adopt [Semantic Versioning](https://semver.org/) for real: `package.json`
      and `herdr-plugin.toml` `version` must always match (currently `1.0.0` in
      both — keep them in lockstep on every bump, or write a one-line script
      that bumps both together so they can't drift).
- [ ] Add a `CHANGELOG.md` (Keep a Changelog format). Backfill entries for the
      commits so far (the git log already has good conventional-commit
      messages to draw from).
- [ ] Bump policy is now mandatory, not just decided: contributors must use
      Conventional Commits (`CONTRIBUTING.md`) so the bump can be derived
      from commit types since the last tag (`fix:` -> patch, `feat:` ->
      minor, `feat!:`/`BREAKING CHANGE:` -> major) instead of a human
      re-deciding it by memory every release.
- [ ] Consider enforcing this in CI (e.g. a commitlint job on PRs) once
      there are outside contributors, so a wrongly-typed commit is caught
      before merge rather than silently producing a wrong version bump.

## Releases and tagging

- [ ] Tag each release as `vX.Y.Z` (annotated tag, e.g.
      `git tag -a v1.0.0 -m "..."`) so `herdr plugin install <owner>/live-sync-panes --ref v1.0.0`
      is meaningful and pins to something stable.
- [ ] Use `gh release create vX.Y.Z --notes-file <(changelog section)` once
      pushed, so GitHub Releases mirrors `CHANGELOG.md` instead of drifting
      from it.
- [ ] Consider a lightweight release script/`justfile`/npm script that: bumps
      both version fields, updates `CHANGELOG.md`'s `Unreleased` section into a
      dated entry, tags, and pushes — so a release is one command, not a
      five-step manual ritual prone to forgetting a step.

## CI

- [ ] `.github/workflows/test.yml` already runs typecheck + tests on Node
      23.6/24 for push/PR — add a status badge to `README.md` once pushed.
- [ ] Consider a separate release workflow that runs on tag push (`on: push:
      tags: ['v*']`) to auto-create the GitHub Release from `CHANGELOG.md`.

## Distribution

- [ ] Repo is git-installed (`herdr plugin install owner/repo`), not published
      to a package registry — Herdr has no npm-equivalent central registry, so
      there's nothing to "publish" beyond the GitHub repo itself existing and
      being public.
- [ ] Add the `herdr-plugin` GitHub topic once public, for discoverability
      (used by the community's informal marketplace/search, per
      `github.com/topics/herdr-plugin`).
- [ ] Consider listing in `yigitkonur/awesome-herdr` (a community-curated
      Herdr ecosystem guide) once stable, for visibility beyond organic
      search.
- [ ] Optional: submit to Herdr's own plugin marketplace
      (`herdr.dev/plugins/`) if/when that has a submission process — check
      `herdr.dev/docs/plugins/` for whether one exists yet.

## Before going public (private -> public repo)

- [ ] Re-read `README.md`/`CONTRIBUTING.md` once more with fresh eyes for
      anything private-context-specific that shouldn't be in a public repo
      (there shouldn't be any, but worth a pass).
- [ ] Confirm `LICENSE` (MIT) and copyright line are correct.
- [ ] Decide whether GitHub Issues/Discussions are enabled and what the
      support expectation is (even an informal "best-effort, no SLA" note in
      `CONTRIBUTING.md` sets expectations).
- [ ] Flip the repo from private to public (`gh repo edit --visibility public`)
      only when the above is done, not before.

## Open design questions (not urgent, worth deciding eventually)

- [ ] Should the live-sync auto-shrink amount be configurable, for users on
      very narrow terminals where even the enforced minimum feels large?
- [ ] Bun compatibility is implemented (`bin/run` auto-detects it) but never
      verified against a real Bun install (none available in the dev
      environment this was built in) — worth a real smoke test on a machine
      that has Bun before calling Bun support fully proven, not just
      plausible.
