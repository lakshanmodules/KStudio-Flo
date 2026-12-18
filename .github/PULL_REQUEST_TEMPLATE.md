## What changed

<!-- One paragraph. What the change does, and why it is needed. -->

## What was measured

<!-- The numbers, quoted as they printed. A preset proof, a PSNR, a jitter figure, a test run.
     "It works" is not a measurement, and a claim without one will be sent back. -->

```
paste the run here
```

## Checks

- [ ] `node harness/engines.test.mjs` passes
- [ ] `node harness/presets.test.mjs` passes, if a preset or the encoder path changed
- [ ] `README.md`'s preset table and `BUILD-ORDER.md`'s status lines match what this change does
- [ ] No secrets, tokens, keys or `.env` values in the diff
- [ ] The change is GPL-3.0-only compatible, and no code was copied from a project that forbids it
