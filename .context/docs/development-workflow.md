---
type: doc
name: development-workflow
description: Setup, day-to-day commands and recipes
category: workflow
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Development workflow

## Requirements

- Node.js 22 or later, and npm.

## First run

```bash
git clone https://github.com/NicollasFrazao/logline.git
cd logline
npm ci            # installs the dependencies and, through `prepare`, the husky hooks
npm run gate      # every check; green on a fresh clone
```

## Day to day

| Command | What it does |
| --- | --- |
| `npm run gate` | The quality gate: every check, one after the other, stopping at the first failure |
| `npm test` | Every test project once (`unit` and `tooling`), without coverage |
| `npm run test:unit` | The tests of `src/` (`test/**/*.test.ts`) |
| `npm run test:tooling` | The tests of the local ESLint rules and of `scripts/` (`*.test.mjs`) |
| `npx vitest run test/domain/level.test.ts` | One test file |
| `npx vitest` | The tests in watch mode |
| `npm run lint` | ESLint over the repository |
| `npm run typecheck` | TypeScript 7, no emit |
| `npm run build` | Compiles `src/` to `dist/` |
| `npm run export:context` | Rewrites the agent surfaces from `.context/docs/README.md` |

`npx tsc` runs TypeScript 6 (the version the tools need), not the compiler of the project; use
`npm run typecheck` or `npm run build`.

## Change the context base

- Edit `.context/docs/README.md`, then run `npm run export:context`; `npm run check:context` fails while a
  surface differs from it.
- A new guide, agent or skill gets its first version from the dotcontext MCP, then is edited
  directly; add its line to the index in the same change.

## Recipes

### Add a module to a layer

1. Read [architecture.md](architecture.md), "Where things go", and pick the folder.
2. Add the file under `src/<layer>/` with a doc comment on every export, and name things from the
   [glossary](glossary.md) (add a row for a new concept).
3. Export what is public from `src/index.ts`, or `src/firehose.ts` for code that needs the AWS SDK;
   dependency-cruiser fails on a module nothing imports.
4. Add its test at the mirror path under `test/` (`src/domain/level.ts` → `test/domain/level.test.ts`).
5. Update "What exists today" in [architecture.md](architecture.md), then run `npm run gate`.

### Add a transport (from phase 2 on)

1. Implement the `Transport` port of `src/application/` in a new file of `src/infrastructure/`.
2. Test it at its mirror path under `test/infrastructure/`, with a temporary directory or an
   in-memory stream, never a real service.
3. Export it from the right entry point, and add its row to [data-flow.md](data-flow.md) and the
   glossary when it brings a new concept.

### Add a local ESLint rule

1. Write the rule in `eslint-rules/<name>.mjs` and its tests in `eslint-rules/<name>.test.mjs`, with
   `ruleTester` from `eslint-rules/rule-tester.mjs`.
2. Register it in `eslint.config.js` under `local/` at `error`.
3. Run `npm run test:tooling`, then `npm run gate`.

### Record a decision

1. Copy [adr/TEMPLATE.md](adr/TEMPLATE.md) to the next number in `.context/docs/adr/`.
2. Add its row to [adr/README.md](adr/README.md) in the same pull request.
