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
| `npm run gate` | every check below, in this order, stopping at the first failure: `lint`, `typecheck`, `check:architecture`, `check:unused`, `check:context`, `check:docs`, `test:coverage`, `build` | everything CI will catch |
| `npm run lint` | `eslint . --max-warnings 0` with `eslint.config.js` | type-aware lint (`strictTypeChecked`, `stylisticTypeChecked`), Sonar rules, readability limits, TSDoc on exports (summaries as complete sentences that do not repeat the name), `TODO(#N)` comments, the local rules in `eslint-rules/` |
| `npm run typecheck` | `tsc --noEmit` from TypeScript 7 (`node_modules/typescript7`) | type errors, strict mode |
| `npm run check:architecture` | `depcruise src test` with `.dependency-cruiser.cjs` | imports that break the layer rules, cycles, orphans, devDependencies in `src/`, unresolvable imports |
| `npm run check:unused` | `knip` with `knip.jsonc` | unused files, exports, types and dependencies |
| `npm run check:context` | `scripts/check-context-surfaces.mjs` | an agent surface (`AGENTS.md`, `.claude/CLAUDE.md`, `.github/copilot-instructions.md`) that is not a copy of `.context/docs/README.md` |
| `npm run export:context` | `scripts/check-context-surfaces.mjs --write` | nothing: it rewrites the surfaces from the index |
| `npm run check:docs` | TypeDoc with `typedoc.json` (`treatWarningsAsErrors`, `excludeInternal`, the `invalidLink`, `notExported` and `notDocumented` validations), JSON output only in `.typedoc/`, then `scripts/check-doc-examples.mjs` on that JSON | an export of `src/index.ts` without a doc comment or an `@example`, a broken `{@link}`, any TypeDoc warning |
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

Every workflow sets `permissions` explicitly, starting from `contents: read` or nothing. Third-party
actions are pinned by commit SHA, with the version in a comment; Dependabot keeps both up to date.

### `ci.yml`: on push to `master` and on pull requests

One job per check, each on Node 22 after `npm ci` (with `HUSKY=0`), so each one is a required check
of the `default-branch` ruleset on its own. Renaming a job breaks its required check: update the
ruleset in the same change.

| Job | Runs | Catches |
| --- | --- | --- |
| `lint` | `npm run lint` | as the script |
| `typecheck` | `npm run typecheck` | as the script |
| `architecture` | `npm run check:architecture` | as the script |
| `unused` | `npm run check:unused` | as the script |
| `test` | `npm run test:coverage`, and uploads `coverage/` as an artifact | as the script |
| `build` | `npm run build` | as the script |
| `audit` | `npm audit --omit=dev --audit-level=high` | a known high or critical vulnerability in a runtime package |
| `context` | `npm run check:context` | as the script |
| `docs` | `npm run check:docs` | as the script |
| `commitlint` | `commitlint --from <base> --to <head>`, pull requests only | any commit of the pull request that is not a Conventional Commit |

`commitlint.config.js` ignores Dependabot's own messages (`build(deps-dev): bump ...` for npm,
`ci(deps): bump ...` for the actions): their bodies carry release-note lines longer than
`body-max-line-length`, and Dependabot cannot be configured to shorten them.

### `codeql.yml`: on push to `master`, on pull requests and weekly

CodeQL with the `security-and-quality` queries, one job per language: `CodeQL (javascript-typescript)`
for the code and `CodeQL (actions)` for the workflows.

### `pipeline.yml`: on issues and pull requests

The board sync and the agent, from the shared workflows in `NicollasFrazao/.github`, pinned by
commit SHA. Each job is off until its repository variable is `true`: `BOARD_SYNC_ENABLED`,
`AGENT_ENABLED`.

## Dependabot

`.github/dependabot.yml`, weekly:

- **npm**, commits prefixed `build` with the scope (`build(deps-dev): ...`, no release), grouped by
  tool family: `lint`, `test`, `analysis` (dependency-cruiser, knip), `typescript` (both compilers
  and `@types/*`), `commit-hooks` (commitlint, husky, lint-staged). Held majors: `@types/node`
  (moves with the supported Node, 22) and `typescript` (TypeScript 6 stays for the tools of TD-2).
- **github-actions**, commits prefixed `ci`.

## Community files

| File | For |
| --- | --- |
| `CONTRIBUTING.md` | branches, Conventional Commits and the version they decide, the gate, closing keywords |
| `SECURITY.md` | private vulnerability reporting |
| `.github/pull_request_template.md` | Description, Issue, Verification as results, Risks |
| `.github/ISSUE_TEMPLATE/` | bug report and feature request forms; blank issues off |
| `.github/CODEOWNERS` | every path owned by `@NicollasFrazao` |
