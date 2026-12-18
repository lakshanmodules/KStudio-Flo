# Contributing

## The one rule

Nothing is claimed until it has been measured. If a preset says it writes ProRes 4444, a test renders
it and ffprobes the file. If a stabiliser says it reduces jitter, a number is measured on the output.
A feature that cannot be done properly is reported absent with a reason, never offered as a version
that half works.

That is also why the engine gate exists. `src/core/engines.js` decides what a build can do, and a
desktop engine cannot come back ready in the browser build. Do not add a button that bypasses it.

## Getting set up

Node 22 or later, plus `ffmpeg` and `ffprobe` on `PATH` for the preset proof.

```
npm ci
node harness/engines.test.mjs
node harness/presets.test.mjs
```

`npm ci` installs nothing: the package has no runtime dependencies, and the lockfile is committed so
the install step stays reproducible.

## What a change needs before it goes up

- A test that fails without the change. The harness is plain Node, no framework, so a test is a
  script that prints `PASS` or `FAIL` per assertion and exits non-zero on any failure.
- The measurement, in the pull request, quoted as it printed. "It works" is not a measurement.
- The preset table in `README.md` and the numbers in `BUILD-ORDER.md` updated when a preset or its
  parameters change.
- No secrets, tokens, keys or `.env` values, ever. The scan runs before every push; if it finds one,
  the push stops.

## Scope

Desktop is the product. The browser keeps the light paths: preview, analysis, short clips, the image
upscaler, the engine gate. If a feature needs a real encoder, a GPU, full-quality rotation solving or
minutes of model time per second of footage, it belongs in the desktop runtime.

`BUILD-ORDER.md` is the scope document. Read it before adding a module, and update the status line of
the item you work on rather than leaving it stale.

## Commits and pull requests

- One change per commit, and a subject line that says what changed, in the imperative: `engine:
  decoy keys, the leak report and alerts` rather than `fixed stuff`.
- Say what you measured in the body, with the numbers.
- Keep pull requests small enough to review in one sitting. If a change needs a decision from the
  maintainer, open it as an issue first.

## Licence

By contributing you agree that your contribution is licensed under GPL-3.0-only, the licence of this
repository. Do not paste code from a project whose licence does not allow it.

© 2026 Lakshan I R
