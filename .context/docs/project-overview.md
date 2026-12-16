---
type: doc
name: project-overview
description: What the project does, for whom, the stack, and in which phases it is built
category: overview
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Project overview

logline is a structured logger for high-volume Node.js services, published as
`@nicollasfrazao/logline`. It writes JSON records with levels and context, carries a request context
through async code, redacts sensitive data before anything is written, and delivers records through
pluggable transports, including batched delivery to Amazon Kinesis Data Firehose. It is written from
scratch as a portfolio project; the plan is the umbrella issue
[#1](https://github.com/NicollasFrazao/logline/issues/1).

## Who uses it

- **Developers of Node.js services** call the logger on the hot path. They need a disabled level to
  cost nothing, an enabled one to cost a few microseconds, and a typed, documented API.
- **Operators** read the records in a terminal, a file or a log pipeline. They need one JSON object
  per line, stable field names, and no secret in the output.
- **Log pipelines** (Firehose and what sits behind it) receive the records in batches. They need
  bounded batches and a clear policy when delivery fails or the buffer is full.

## Stack

- TypeScript (strict) on Node.js 22 or later, ES modules; Vitest for tests.
- The compiler is TypeScript 7 (the `typescript7` alias); TypeScript 6 stays only for the tools that
  need its JavaScript API (typescript-eslint, dependency-cruiser, knip).
- No runtime dependency in the core; the AWS SDK is an optional peer of the `./firehose` entry point
  ([ADR 0002](adr/0002-no-runtime-dependency-in-the-core.md)).

## Phases

Each phase is one sub-issue of [#1](https://github.com/NicollasFrazao/logline/issues/1) and one pull
request, in this order.

| Phase | Issue | Scope |
| --- | --- | --- |
| 1. Foundation 1/4 — done | [#2](https://github.com/NicollasFrazao/logline/issues/2) | Package, TypeScript, build and tests, with the log levels |
| 1. Foundation 2/4 — done | [#10](https://github.com/NicollasFrazao/logline/issues/10) | Lint, layer rules, unused-code check, commit hooks and the gate |
| 1. Foundation 3/4 — done | [#11](https://github.com/NicollasFrazao/logline/issues/11) | The context base from the `.context` template, ADRs 0001 and 0002 |
| 1. Foundation 4/4 — done | [#12](https://github.com/NicollasFrazao/logline/issues/12) | CI, community files and repository automation |
| 2. Core logger 1/4 — done | [#25](https://github.com/NicollasFrazao/logline/issues/25) | Safe JSON and error serialization |
| 2. Core logger 2/4 — done | [#26](https://github.com/NicollasFrazao/logline/issues/26) | Redaction |
| 2. Core logger 3/4 — done | [#27](https://github.com/NicollasFrazao/logline/issues/27) | Records, the `Logger` and its transport, clock and context source ports |
| 2. Core logger 4/4 — done | [#28](https://github.com/NicollasFrazao/logline/issues/28) | Console transport, system clock and `createLogger`, the public API |
| 3. Request context | sub-issue of #1 | `AsyncLocalStorage` request context and the HTTP middleware |
| 4. Delivery | sub-issue of #1 | File transport, batching transport and the Firehose sink |
| 5. Fallback and serverless | [#8](https://github.com/NicollasFrazao/logline/issues/8) | Fallback transports and serverless flushing |
| 6. Integrations | [#9](https://github.com/NicollasFrazao/logline/issues/9) | Fastify plugin, OpenTelemetry correlation, context across processes |
| 7. Benchmarks | [#7](https://github.com/NicollasFrazao/logline/issues/7) | Benchmarks and the performance report |
| 8. Release | sub-issue of #1 | v1.0.0: documentation, examples, changelog |

## Current state

The core logger (phase 2) is built. `createLogger` gives a `Logger` that writes redacted JSON lines
at six levels (`trace`, `debug`, `info`, `warn`, `error`, `fatal`), with child bindings, error
serialization with causes, and safe JSON for any value; by default to the console (`error` and
`fatal` to the standard error), at the level of `LOG_LEVEL` or `info`, with `service` and
`environment` from `LOG_SERVICE` and `NODE_ENV`. The package exports `createLogger`, the
`ConsoleTransport`, the levels and every type their signatures reach. The gate runs lint, typecheck,
the layer rules, the unused-code check, the context-surface check, the public API docs check, the
tests with coverage and the build; CI runs the same checks, one job each, plus `audit`, `commitlint`
and CodeQL. There is no request context, file or batching transport yet.

## Principles

- **Nothing on the hot path that can wait.** A disabled level returns before any work; serialization
  and I/O can leave the main thread. Performance claims are measured (phase 7), never asserted.
- **Redaction before output.** No transport ever receives a record that has not been through
  redaction.
- **No runtime dependency in the core.** Everything a service needs to log comes with the package;
  the AWS SDK is needed only by the one entry point that talks to AWS.
- **A burst is not an outage.** Buffers are bounded with an explicit overflow policy, and sampling and
  flood control limit what a burst can write.
- **Written from scratch.** No code is copied from another logging library.
