# Visual QA matrix, December 21, 2026

`run.mjs` draws 1,650 combinations in the built app, writes contact sheets of 12 cases each and checks the geometry with
its own calculations. It is evidence for a review, not a test: it always finishes with a list of flags, and many flags are
expected (for example crossings when two objects overlap).

| Set | Cases | Content |
|---|---:|---|
| A | 1,014 | every object type connected to every other, three line styles, with and without text, six placements |
| B | 456 | eight texts (long words, emoji, Arabic, Chinese, ...) in every object type and three sizes |
| C | 180 | connector labels by style, length, distance, width and dash |

```sh
pnpm build && pnpm preview   # in a second terminal
node docs/visual-qa-2026-12-21/run.mjs --out test-results/visual-qa
node docs/visual-qa-2026-12-21/run.mjs --set C --out test-results/visual-qa-c
node docs/visual-qa-2026-12-21/run.mjs --case A0001
```

The output folder receives `sheets/*.png`, `cases.json`, `flags.json` and `summary.md`. Give runs that work at the same
time separate folders. Compare `summary.md` and the sheets of two builds to see what a change altered.
