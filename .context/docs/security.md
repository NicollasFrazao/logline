---
type: doc
name: security
description: The rules every change follows, the checks that guard them, and how to report a vulnerability
category: security
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Security

A logger handles whatever the service passes it, so its risks are mostly in what it writes: secrets
and personal data reaching a log, a crafted value breaking the output, and a burst exhausting memory.

## Rules

- **Redaction runs before any transport.** No code path hands a transport a record that has not
  been through redaction; a new transport never redacts on its own instead.
- **Redaction also covers errors and bindings.** Error messages, causes and properties, child
  bindings and request context go through the same rules as the call's fields.
- **The output is always valid JSON, one record per line.** Serialization escapes control characters
  and newlines, so a logged value cannot forge a second record.
- **Logging a value never runs the caller's code unexpectedly or throws.** Getters that throw, cycles
  and huge values are contained by the safe JSON serializer.
- **Buffers are bounded.** A burst of records is dropped by policy, never allowed to grow memory
  without limit.
- **No credentials in the package.** The Firehose adapter relies on the AWS SDK's own credential
  resolution and never stores or logs credentials.
- **No runtime dependency in the core** ([ADR 0002](adr/0002-no-runtime-dependency-in-the-core.md)):
  less code from third parties in every service that logs.
- Secrets live only in the environment; tests use made-up values and no real AWS account.

## Checks

| Check | Where |
| --- | --- |
| Unsafe patterns (injection, weak crypto, ReDoS) | `eslint-plugin-sonarjs` rules, in `npm run lint` |
| A devDependency imported at run time | dependency-cruiser, `npm run check:architecture` |
| Redaction, serialization and buffer limits | the unit tests of phases 2 and 4 ([testing-strategy.md](testing-strategy.md)) |
| Known high or critical vulnerabilities in runtime packages | `audit` CI job (`npm audit --omit=dev --audit-level=high`) |
| Static analysis of the code and the workflows | CodeQL (`.github/workflows/codeql.yml`), `javascript-typescript` and `actions`, on every pull request, on `master` and weekly |
| A third-party action replaced under its tag | every action pinned by commit SHA, with the version in a comment |
| Dependency updates | Dependabot (`.github/dependabot.yml`), weekly, npm and github-actions |

## Reporting a vulnerability

Privately, through GitHub's private vulnerability reporting on the repository, never in a public
issue. [`SECURITY.md`](../../SECURITY.md) has what to include and the scope.
