---
type: agent
name: Code Reviewer
description: Review a diff against the layer rules, the doc-comment and readability rules, and the quality gate
agentType: code-reviewer
phases: [R, V]
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Code reviewer

## Before approving

- Every CI job is green (the list is in [development-conventions.md](../docs/development-conventions.md),
  "Quality gate"). The PR's Verification section states results ("18/18 tests, coverage 100%"), not
  "tested".
- No new suppression (an ignore comment, a baseline, an exclude entry) without a same-line reason you
  agree with. No `TODO` without its issue number.
- The PR closes its issue with an English keyword (`Closes #N`), and every review thread is resolved.
- A change to a guide, an agent or a skill keeps the index and the agent surfaces in step
  (`npm run check:context`).

## Where bugs hide in this code

1. **I/O in the domain.**
   `process.env`, `Date.now()`, `console` or a global in `src/domain` or `src/application`.
   dependency-cruiser catches imports; read for globals too.
2. **Mutable records and bindings.** A child logger that changes its parent's bindings, or a
   transport that mutates a record another transport also receives.
3. **Doc comments that repeat the signature.** The summary says what the code does for the caller,
   starting with a verb in the third person, and does not restate the name; parameter and return
   tags only add what the type does not say. The lint catches a summary made only of the name's
   words, not one that paraphrases it. In a published package, an export without `@example` or a
   `@deprecated` without its replacement.
4. **A record that skips redaction.** A new path from the logger to a transport (an error handler, a
   fallback, a flush) that does not pass through redaction. Ask for a test that logs a redacted path
   through that route and finds it absent from the output.
5. **Work before the level check.** Building the record, serializing or reading the request context
   before `isEnabled`. Ask for a test that a disabled level never calls the serializer or a transport.
6. **A throw into the caller.** A getter that throws, a cycle, a `BigInt`, or a failing stream reaching
   the code that logged. Ask for a test per awkward value.
7. **An unbounded buffer.** A queue without a maximum or without its overflow policy. Ask for a test
   that fills it.
8. **A runtime dependency.** A new entry in `dependencies`, or the AWS SDK imported outside the
   Firehose adapter and `./firehose` ([ADR 0002](../docs/adr/0002-no-runtime-dependency-in-the-core.md)).

## Tests to ask for

A domain rule: a unit test per invariant and per error, with no stream or file. A transport or sink:
the success and the failure paths, against an in-memory stream or a temporary directory. A port: its
contract test against every adapter.
