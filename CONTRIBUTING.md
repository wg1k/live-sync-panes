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
