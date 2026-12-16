---
type: doc
name: testing-strategy
description: Test types, the coverage gate, and what each change must test
category: testing
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Testing strategy

## Test types

Vitest runs two projects, declared in `vitest.config.ts`.

| Type | Folder | What it covers |
| --- | --- | --- |
| Unit (`unit` project) | `test/`, mirroring `src/` (`*.test.ts`) | the domain, the logger and the adapters, with in-memory streams and sinks |
| Tooling (`tooling` project) | `eslint-rules/*.test.mjs`, `scripts/*.test.mjs` | the local ESLint rules, the context-surface script and the doc-examples script |
| Benchmarks (planned, phase 7) | to be decided in [#7](https://github.com/NicollasFrazao/logline/issues/7) | the overhead of the logger against a baseline; not part of the gate |

## Conventions

- **Files mirror the code**: the test of `src/domain/level.ts` is `test/domain/level.test.ts`.
- Tests import from the public entry point (`src/index.js`) when the code under test is public.
- A test names the behaviour, not the method: `it('lists every level from the least to the most severe')`.
- **Arrange, act, assert**: three blocks separated by a blank line, one act per test, and one reason
  to fail.
- **A table for the same behaviour over many inputs**: `it.each` with a typed table, as in
  `test/domain/level.test.ts`.
- **Fakes over mocks.** An in-memory transport or sink is a class in the test support folder, reused
  by every test of that port (`test/support/memory-transport.ts`, `test/support/fixed-clock.ts`). A mock is for an interaction the test is about (a flush called, a write
  not made), not for supplying data.
- Time is injected (a clock port), never read from the system in the domain or the application;
  tests move a fixed clock, never sleep.
- **Limits that keep the suite fast and deterministic**: a unit test has no network, disk or random
  source it does not control; a test that needs the disk writes under a fresh temporary directory
  and removes it in `afterEach` (as `scripts/context-surfaces.test.mjs` does); a slow test has an
  explicit timeout.
- Local ESLint rules are tested with `ruleTester` from `eslint-rules/rule-tester.mjs`, which wires
  ESLint's `RuleTester` to Vitest.
- In `test/`, magic numbers and repeated strings are allowed: they are the cases and the assertions.

## Coverage gate

80% minimum on statements, branches, functions and lines of `src/**/*.ts`, checked by
`npm run test:coverage` inside `npm run gate`. A drop is fixed with tests, never by lowering the
threshold or excluding files.

## What each change must test

| Area | Must prove |
| --- | --- |
| Levels (`src/domain/level.ts`) | every severity, the order, which values are levels, and which records pass a threshold |
| Serialization (`src/domain/safe-json.ts`, `src/domain/serialize-error.ts`) | any value serializes without throwing and `JSON.parse` reads the result back: cycles, depth, `BigInt`, `toJSON` and getters that throw, errors with causes |
| Records (phase 2) | every record carries the level, time, message, bindings and fields of its call |
| Redaction (phase 2) | a configured path never reaches a transport, at any depth, including in error fields |
| Logger (phase 2) | a disabled level builds no record; child bindings appear on every record of the child |
| A new transport | it passes `describeTransportContract` (`test/support/transport-contract.ts`) |
| `createLogger` (`src/index.ts`) | each option and its environment default, read through `vi.stubEnv`; no default secret reaches a transport's output |
| Request context (phase 3) | the context follows the request across `await`, timers and streams, and never leaks between requests |
| Batching and Firehose (phase 4) | batches respect the size limits; the overflow policy holds when the buffer is full; a failed batch is retried or reported, never lost silently |
| Local ESLint rules | each rule flags what it must and accepts what it must |
| Context surfaces | the check fails on a missing or drifted surface and passes after an export |

## Today

423 tests in 16 files; coverage 100% of statements, functions and lines, 97.44% of branches:

- `test/domain/level.test.ts` — the levels (`unit`);
- `test/domain/safe-json.test.ts` — `toPlain` and `toJson`: cycles, depth, `toJSON`, throwing
  getters, Buffers, nested errors, `__proto__` keys, and `JSON.parse` on every hostile input (`unit`);
- `test/domain/serialize-error.test.ts` — `serializeError`: the fields, the cause chain and its limit,
  cause cycles, non-errors and errors from another realm (`unit`);
- `test/domain/redaction.test.ts` — `createRedactor`: keys, paths, value patterns, URLs and the
  censor modes (`unit`);
- `test/domain/log-record.test.ts` — the record: the line order, the reserved keys, the bindings
  fragment and its fallback, the line computed once (`unit`);
- `test/application/logger.test.ts` — the `Logger`: a disabled level that builds nothing, children,
  precedence of call fields, bindings and context, `error(err, msg, fields)`, failing transports,
  per-transport thresholds, `flush` and `close`, and no default secret reaching a transport (`unit`);
- `test/application/transport.test.ts` — the `Transport` contract (`test/support/transport-contract.ts`)
  run against the in-memory transport (`unit`);
- `test/infrastructure/console-transport.test.ts` — the `ConsoleTransport`, over in-memory writable
  streams (`test/support/memory-stream.ts`): the `Transport` contract, one line and a single `write`
  per record, the stream chosen by level, the default streams, the threshold that formats nothing,
  and the `pretty` format (`unit`);
- `test/index.test.ts` — `createLogger`: the defaults, `LOG_LEVEL`, `LOG_SERVICE` and `NODE_ENV`
  through a stubbed environment (`vi.stubEnv`), an invalid `LOG_LEVEL` falling back to `info`, the
  bindings, `redact` and `redact: false`, the failure report on `process.stderr`, and no default
  secret reaching the console stream end to end (`unit`);
- `eslint-rules/*.test.mjs` — the five local rules (`tooling`);
- `scripts/context-surfaces.test.mjs` — the context-surface check and export (`tooling`);
- `scripts/check-doc-examples.test.mjs` — the `@example` check of `npm run check:docs`, over
  TypeDoc's JSON for a fixture export (`tooling`).
