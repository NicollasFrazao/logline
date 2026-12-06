---
type: doc
name: tech-debt
description: Known gaps, with the reason each is still open and what closes it
category: workflow
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Technical debt

Gaps we know about and chose to leave open for now. Each row says why, and what closes it: an issue,
a phase, or a decision still to be taken. A pull request that opens a gap adds its row; the one that
closes it removes the row.

| Id | Gap | Why it is open | What closes it |
| --- | --- | --- | --- |
| TD-1 | No CI, no `SECURITY.md`, no Dependabot or CodeQL: the gate runs only locally | The foundation is split in four steps; this is the last one | [#12](https://github.com/NicollasFrazao/logline/issues/12) |
| TD-2 | Two TypeScript versions installed: 7 compiles, 6 serves typescript-eslint, dependency-cruiser and knip | Those tools need TypeScript's JavaScript API, which TypeScript 7.0 does not ship | typescript-eslint's TypeScript 7 backend reaching a stable release (it needs TypeScript 7.1), and dependency-cruiser and knip following |
| TD-3 | `eslint.config.js` uses three `@stylistic` rules the plugin marks deprecated (`function-paren-newline`, `object-curly-spacing`, `object-curly-newline`); `npm run lint` prints a warning for each | They still work, and their replacement (`list-style`) needs its own check that it keeps the same layout | A decision to move to `list-style`, in its own pull request |
