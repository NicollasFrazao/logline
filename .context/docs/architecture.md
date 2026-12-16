---
type: doc
name: architecture
description: Layers and their dependency rules, where each kind of code goes, and the composition root
category: architecture
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Architecture

logline is a library, so there is no framework to keep at the edges; what the layers keep apart is
the logic of a log record (levels, the record, serialization, redaction) and everything that touches
Node.js or the outside world (streams, files, `AsyncLocalStorage`, HTTP, AWS). The logic sits in
`src/domain` as plain TypeScript with no import from outside it; I/O sits in adapters. The reasoning
is in [ADR 0001](adr/0001-layered-architecture.md); the dependency policy is in
[ADR 0002](adr/0002-no-runtime-dependency-in-the-core.md).

## Layers

```
src/
  domain/          levels, the record, error serialization,        nothing outside domain
                   safe JSON, redaction
  application/     the Logger, the Transport and BatchSink ports,   domain
                   the batching transport
  infrastructure/  console, file and Firehose adapters,             domain, application, Node, SDKs
                   the AsyncLocalStorage request context
  http/            request-logging middleware (Node http, Express)  domain, application, Node
  index.ts         entry point @nicollasfrazao/logline             everything but ./firehose
  firehose.ts      entry point @nicollasfrazao/logline/firehose    the Firehose adapter (planned)
```

### Layer rules

Each rule is checked by dependency-cruiser (`.dependency-cruiser.cjs`, `npm run check:architecture`).

| Rule | Why |
| --- | --- |
| `src/domain` imports nothing outside `src/domain`: no npm package, no Node built-in | The record logic runs and is tested anywhere, and never pulls I/O onto the hot path by accident |
| `src/application` imports only `src/domain` | The `Logger` depends on ports it declares; adapters plug in from outside |
| `src/infrastructure` and `src/http` never import each other | Adapters meet only through the domain and the application |
| No layer imports `src/index.ts` | The entry point is the public surface: it imports the layers, never the reverse |
| `src/` never imports `test/` | Test support is not shipped |
| `src/` never imports a devDependency | The published package must not need one at run time |
| No cycles | A cycle makes load order matter and the layers meaningless |
| No orphans (the entry points and `.d.ts` files excepted) | A module nothing imports is dead code |
| Every import resolves | A broken path fails the check, not the user |

### Where things go

| Kind of code | Folder |
| --- | --- |
| A level, the shape of a record, a pure rule over a record (serialization, redaction) | `src/domain/` |
| The `Logger`, a port (`Transport`, `BatchSink`), logic over ports (batching) | `src/application/` |
| Code that writes somewhere, reads the clock or the environment, or calls an SDK | `src/infrastructure/` |
| Middleware for an HTTP server or framework | `src/http/` |
| What the package exports | `src/index.ts`, or `src/firehose.ts` for what needs the AWS SDK |
| Unit tests | `test/`, at the path that mirrors the code |
| Local ESLint rules | `eslint-rules/` |
| Developer scripts | `scripts/` |

### Design rules inside the layers

- Constructor injection only; no service location outside the entry points.
- Composition over inheritance. Value objects and records are immutable (`readonly`, frozen where
  shared).
- Variation points are interfaces (ports) with one implementation each until a second one is needed.
- Errors are dedicated classes extending one base, named for what went wrong.
- Nothing in `domain` or `application` reads the clock, the environment or a global: they come in
  through a port or a parameter.

## What exists today

- `src/domain/level.ts` — the six levels, their severities, `isLevel` and `isEnabled`.
- `src/domain/markers.ts` — the placeholders `[Circular]`, `[Truncated]`, `[Unserializable]` and
  `[REDACTED]`.
- `src/domain/serialize-error.ts` — `serializeError`, which turns any thrown value into a serialized
  error with its chain of causes, and recognises errors from another realm.
- `src/domain/safe-json.ts` — `toPlain` and `toJson`, which turn any value into a JSON-safe tree or
  line without throwing.
- `src/domain/redaction.ts` — `createRedactor`, which compiles redaction rules (a key set, a path
  trie, the combined value patterns) once into a redactor that walks the plain tree of `toPlain` in a
  single pass and copies only the branches it changes. It uses the global `URL` (a web standard, not
  an import) to strip the credentials and sensitive parameters of URLs.
- `src/domain/own-property.ts` — guarded reads and `__proto__`-safe writes shared by the modules
  above.
- `src/domain/log-record.ts` — the `LogRecord`: time, level, message, merged fields and serialized
  error, frozen, with a line computed once by `toLine()`; the reserved keys and the bindings
  serialized once into a fragment of the line ([ADR 0004](adr/0004-record-line-format.md)).
- `src/application/transport.ts` — the `Transport` port (a threshold, a synchronous `write` that must
  not throw, optional `flush` and `close`) and the `ErrorReporter` a logger tells of a failing
  transport.
- `src/application/clock.ts`, `src/application/context-source.ts` — the `Clock` and `ContextSource`
  ports, both injected.
- `src/application/logger.ts` — `createLogger` and the `Logger`: the six level methods, `child`,
  `isLevelEnabled`, `flush` and `close`. It redacts the fields, the context and the error before any
  transport sees the record ([ADR 0003](adr/0003-redaction-runs-before-transports-on-a-copy.md)).
- `src/infrastructure/console-transport.ts` — the `ConsoleTransport`: one line per record, written
  with a single `write`, to the standard output, or to the standard error for `error` and `fatal`;
  the streams are injectable, and a `pretty` format writes the time, the level, the message, then
  the fields. A record below its threshold is not formatted.
- `src/infrastructure/system-clock.ts` — `systemClock`, the `Clock` over `Date`, and
  `emptyContextSource`, the `ContextSource` that gives no fields until the request context of
  phase 3 replaces it.
- `src/index.ts` — the composition root and the public API. `createLogger` reads the environment
  (`LOG_LEVEL`, `LOG_SERVICE`, `NODE_ENV`), the only place the package does, and wires the
  application's logger with the console transport, the system clock and the redactor; the first
  failure of each transport goes to `process.stderr`. It exports `createLogger`, the
  `ConsoleTransport`, the levels, and every type their signatures reach.

`src/http` and `src/firehose.ts` do not exist yet; the rules above already apply to them.

## Runtime

Nothing runs on its own: logline is a library loaded into the service that uses it. Today it has no
process, worker or timer. The worker-thread transport (planned) will move serialization and I/O to a
worker thread owned by the logger; the batching transport will flush on size and on a timer.
