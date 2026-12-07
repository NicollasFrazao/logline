## Description

<!-- What changes and why. If it fixes a defect, say what happened before. -->

## Issue

<!--
The keyword must be one GitHub recognizes, in English: `Closes`, `Fixes` or `Resolves`
(or `closed` / `fixed` / `resolved`). Anything else is a plain mention, and the
issue stays open after the merge without anyone noticing.

Pasting the issue URL does not link it either. Use the number: `Closes #123`.
Check the issue appears under "Development" on the pull request after opening it,
because the failure is silent.
-->

Closes #

## Verification

<!-- Results, not "tested": "18/18 tests, coverage 100/100/100/100". -->

- [ ] `npm run gate` (lint, typecheck, check:architecture, check:unused, check:context, test:coverage, build)

## Risks

<!--
What the review must look at closely, and what was left out on purpose.
If it touches redaction, serialization or a buffer, say what happens to a record
that fails at each step, and whether the output format changes for consumers
already reading it.
-->
