# Contributing

## Requirements

- Herdr **>= 0.7.0**
- Node.js **>= 23.6** (contributing needs npm for `tsc`/tests, even though
  end users can run the plugin with Bun instead — see the main README)

## Setup

```bash
git clone https://github.com/wg1k/live-sync-panes.git
cd live-sync-panes
npm install          # dev-only: typescript, @types/node
herdr plugin link .   # register the local checkout with your running Herdr
```

Edits to `src/*.ts` take effect on the next invocation, no re-link needed.
After editing `herdr-plugin.toml`, run `herdr plugin link .` again to re-read
the manifest.

## Before opening a PR

```bash
npm run typecheck   # tsc --noEmit, strict mode — must be clean
npm test             # node --test — must pass
```

Both also run in CI (`.github/workflows/test.yml`) against Node 23.6 and 24.

## Commit messages: Conventional Commits, required

All commits (and PR titles, if squash-merged) must follow
[Conventional Commits](https://www.conventionalcommits.org/):

```
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

This isn't a style preference: [TODO.md](./TODO.md)'s versioning plan bumps
`package.json`/`herdr-plugin.toml` by deriving the next semver bump from
commit types since the last tag, so a wrongly-typed commit produces a wrong
version bump automatically, not just a messy log.

- `fix:` -> patch bump
- `feat:` -> minor bump
- `feat!:`, `fix!:`, or a `BREAKING CHANGE:` footer -> major bump
- `docs:`, `test:`, `ci:`, `chore:`, `refactor:`, `style:`, `perf:`,
  `build:`, `revert:` -> no release bump on their own

If a commit doesn't clearly fit one type (e.g. a fix that also happens to
add a test), pick the type that matches the *user-visible* effect — `fix:`
if it changes behavior, `test:` only if it's test-only with no behavior
change.

CI (`.github/workflows/commitlint.yml`) checks every commit in a PR, so a
bad message is always caught eventually — but if you'd rather find out
before pushing, there's an **optional** local hook:

```bash
git config core.hooksPath .githooks
```

This is a one-time, per-clone opt-in — nothing in this repo runs that
command for you (no `postinstall` script, nothing automatic). It just
points git at `.githooks/commit-msg`, which runs the same commitlint check
CI does. Skip it entirely if you'd rather not touch your local git config;
CI is the real enforcement either way.

## Line endings

`.gitattributes` normalizes line endings to LF for text files
(`* text=auto eol=lf`), regardless of a contributor's OS or editor
settings — this only affects how git stores/checks out files in this repo,
not any local or global git/editor configuration.

## Code style

- No external runtime dependencies. If a change seems to need one, raise it
  in the PR description first — plain Node/TypeScript stdlib covers this
  project's scope well.
- Keep IO (spawning `herdr`, reading stdin) separate from pure logic
  (parsing, filtering, formatting) as in `src/lib.ts`. IO functions take
  their runner as an injectable parameter with a real-implementation
  default, so logic stays unit-testable without mocking or a live `herdr`
  binary — see `test/lib.test.ts` for the pattern.
- Match the existing comment style: comments explain *why* (e.g. a design
  constraint from Herdr's plugin API), not *what* the code already says.

## Reporting bugs / requesting features

Open a GitHub issue with your Herdr version (`herdr --version`), Node
version (`node --version`), and, for bugs, the exact command or keybinding
that misbehaved plus what you expected instead.
