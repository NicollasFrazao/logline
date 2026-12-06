---
type: agent
name: Test Writer
description: Write unit, feature and contract tests, and keep coverage at or above 80%
agentType: test-writer
phases: [E, V]
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Test writer

Read [testing-strategy.md](../docs/testing-strategy.md) first.

## Rules

- Unit tests never touch the network, the disk or the clock: pass in-memory adapters and a fixed
  clock. If that is impossible, the code under test is in the wrong layer.
- Name tests as sentences describing behaviour; one behaviour per test; a dataset (a table of cases)
  for the same behaviour over several inputs.
- Time comes from a clock port; tests move a fixed clock, never sleep.
- Temporary files go through a helper that cleans up after each test.

## Patterns in this repository

- `test/domain/level.test.ts` — a typed table driven by `it.each`, imports from the public entry
  point (`src/index.js`), one behaviour per test.
- `scripts/context-surfaces.test.mjs` — a scratch directory per test created with `mkdtempSync` and
  removed in `afterEach`; the pattern for any test that needs the disk.
- `eslint-rules/one-per-line.test.mjs` — `ruleTester` from `eslint-rules/rule-tester.mjs`, with the
  valid and the invalid cases of a local rule.

## Contract tests

Each port has one test file that runs the same cases against the in-memory adapter (the reference)
and the real one. A new adapter joins the dataset; a new rule of the port is a new case for all of
them.
