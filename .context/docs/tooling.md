---
type: doc
name: tooling
description: Every script, hook and CI job, and what each one catches
category: tooling
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Tooling

## Scripts

| Script | Runs | Catches |
| --- | --- | --- |
| `npm run gate` | every check below, in this order, stopping at the first failure: `lint`, `typecheck`, `check:architecture`, `check:unused`, `check:context`, `test:coverage`, `build` | everything CI will catch |
| `npm run lint` | `eslint . --max-warnings 0` with `eslint.config.js` | type-aware lint (`strictTypeChecked`, `stylisticTypeChecked`), Sonar rules, readability limits, TSDoc on exports, the local layout rules in `eslint-rules/` |
| `npm run typecheck` | `tsc --noEmit` from TypeScript 7 (`node_modules/typescript7`) | type errors, strict mode |
| `npm run check:architecture` | `depcruise src test` with `.dependency-cruiser.cjs` | imports that break the layer rules, cycles, orphans, devDependencies in `src/`, unresolvable imports |
| `npm run check:unused` | `knip` with `knip.jsonc` | unused files, exports, types and dependencies |
| `npm run check:context` | `scripts/check-context-surfaces.mjs` | an agent surface (`AGENTS.md`, `.claude/CLAUDE.md`, `.github/copilot-instructions.md`) that is not a copy of `.context/docs/README.md` |
| `npm run export:context` | `scripts/check-context-surfaces.mjs --write` | nothing: it rewrites the surfaces from the index |
| `npm test` | `vitest run`, both projects | failing tests |
| `npm run test:unit` / `npm run test:tooling` | one Vitest project | failing tests of `test/`, or of `eslint-rules/` and `scripts/` |
| `npm run test:coverage` | `vitest run --coverage` (v8) | failing tests, coverage of `src/` under 80% on any metric |
| `npm run build` | `tsc -p tsconfig.build.json` from TypeScript 7 | a package that does not compile to `dist/` with declarations |
| `npm run prepare` | `husky` (runs on `npm ci`) | nothing: it installs the git hooks |

TypeScript 6 (`typescript`) is installed only for typescript-eslint, dependency-cruiser and knip,
which need its JavaScript API; `npx tsc` runs it, not the project's compiler.

## Git hooks (husky)

- `pre-commit`: lint-staged (`lint-staged.config.js`), ESLint on the staged `.ts`, `.js`, `.mjs` and
  `.cjs` files.
- `commit-msg`: commitlint with `@commitlint/config-conventional` (`commitlint.config.js`).

## CI

Not yet: `.github/workflows/ci.yml` arrives with
[#12](https://github.com/NicollasFrazao/logline/issues/12), with one job per check of the gate plus
`audit` and `commitlint`, each a required check on `master`. Renaming a job will break the required
check: update the ruleset in the same change. Third-party actions are pinned by commit SHA, with the
version in a comment.

## Dependabot

Arrives with #12: weekly, grouped by tool family. Majors that are migrations are held, each with the
issue that will do it.
