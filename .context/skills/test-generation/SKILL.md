---
type: skill
name: Test Generation
description: Add tests for new code, a new transport or a bug fix in this repository. Use when writing tests for new functionality, adding regression tests, or raising coverage
skillSlug: test-generation
phases: [E, V]
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Test generation

1. Decide the suite:
   code from `src/` → a unit test at its mirror path under `test/` (`unit` project); a local ESLint
   rule or a script → a `.test.mjs` next to it (`tooling` project). An adapter is tested against an
   in-memory stream, a temporary directory or a fake sink, never a real AWS account.
2. List the behaviours from the issue's checklist and the code's doc comment (each documented error is
   a behaviour too). One test per behaviour.
3. For a bug fix, write the failing test first and keep it as the regression test.
4. Use a dataset for the same behaviour over many inputs.
5. Run the coverage, then the static analysis and the linters: tests are analysed and linted like the
   rest of the code.

See [agents/test-writer.md](../../agents/test-writer.md) for the patterns and helpers.
