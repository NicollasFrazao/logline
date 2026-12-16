---
type: doc
name: data-flow
description: How a record moves from the call to the transports, step by step, with its failure points
category: architecture
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Data flow

How a log call becomes output: **record → redaction → transports**. Steps 1 to 5 are built: the
level check (`src/domain/level.ts`), the record (`src/domain/log-record.ts`), redaction
(`src/domain/redaction.ts`), serialization (`src/domain/safe-json.ts`,
`src/domain/serialize-error.ts`) and the `Logger` that ties them to its transports
(`src/application/logger.ts`), wired by `createLogger` (`src/index.ts`) to the console transport
(`src/infrastructure/console-transport.ts`). Each step below says whether it is built, and
the phase of [#1](https://github.com/NicollasFrazao/logline/issues/1) that builds it. The pull request
that builds a step updates its line here.

## The main flow

1. **Level check** — *built* (`src/domain/level.ts`). The logger compares the call's level with its
   threshold through `isEnabled`. A disabled level stops here, before any record is built: this is
   what makes it cost nothing.
2. **Record** — *built* (`src/domain/log-record.ts`, `src/application/logger.ts`;
   [#27](https://github.com/NicollasFrazao/logline/issues/27)). Only for a level that passes, the
   logger reads the time from its `Clock` and the ambient fields from its `ContextSource` (the
   request context of phase 3), and builds one frozen `LogRecord`: the time (ISO 8601), the level,
   the message, the fields and the error. The fields merge the logger's bindings, the context and the
   call's fields; a call field wins over a binding, a binding over the context. An error goes through
   `serializeError` with its causes; `error(err)` without a message takes the error's message. The
   line (`toLine()`, [ADR 0004](adr/0004-record-line-format.md)) is computed once, on demand, and
   reuses the bindings' fragment unless a call field has the key of a binding.
3. **Redaction** — *built* (`src/domain/redaction.ts`;
   [#26](https://github.com/NicollasFrazao/logline/issues/26), wired by
   [#27](https://github.com/NicollasFrazao/logline/issues/27);
   [ADR 0003](adr/0003-redaction-runs-before-transports-on-a-copy.md)). The logger's redactor,
   compiled once by `createRedactor` (the default rules unless one is injected), walks the plain tree
   that `toPlain` makes of each source, so it runs after `toPlain` and before the record is built: the
   bindings once, when `child` is called; the context and the call's fields once per record; the
   serialized error once per record, under the key `error`. The message is not redacted. It censors the value of every key that matches a key
   rule at any depth (case-insensitive; by default `password`, `passwd`, `secret`, `token`,
   `accesstoken`, `refreshtoken`, `apikey`, `authorization`, `cookie`, `set-cookie`, `creditcard`,
   `cvv`, compared without `-` and `_` and matched when contained), of every configured dotted path
   (`*` for one segment), and, in any string, e-mail addresses, bearer tokens, JWTs and card numbers
   that pass the Luhn check. A `URL` reaches it as the string `toPlain` writes for it: an absolute URL
   loses its user and password, and its query and fragment parameters whose names match the key rules
   are censored. The censor mode is `full` (`[REDACTED]`) or `partial` (the last four characters
   kept). It never mutates its input and returns untouched branches by reference. Nothing past this
   step sees an unredacted value.
4. **Serialization** — *built* (`src/domain/safe-json.ts`,
   `src/domain/serialize-error.ts`; [#25](https://github.com/NicollasFrazao/logline/issues/25)).
   `toPlain` turns any value into a JSON-safe tree and `toJson` into one line; neither throws. A
   cycle becomes `[Circular]`, a container deeper than `maxDepth` (10) `[Truncated]`, a throwing
   getter or `toJSON()` `[Unserializable]`; a `bigint` becomes a string, a non-finite number `null`,
   a `Date` its ISO string, a `Map` an object, a `Set` an array, a `Buffer` `{ type: 'Buffer', length }`.
   An error goes through `serializeError`: name, message, stack, code, its other own properties and
   up to `maxCauseDepth` (5) causes.
5. **Transports** — *port and console transport built, other adapters planned for phase 4*
   (`src/application/transport.ts` for the `Transport` port, `src/infrastructure/console-transport.ts`
   for the console; [#28](https://github.com/NicollasFrazao/logline/issues/28)). The same frozen record goes, by
   a synchronous `write`, to every transport whose own threshold it passes; each takes its line from
   `toLine()`. A transport that throws is caught and counted, its first failure is reported on the
   logger's `ErrorReporter` (`createLogger` writes it to `process.stderr`), and the other transports
   still receive the record. `flush()` and `close()` on the logger wait for every transport, and a
   rejection is reported the same way. The console transport writes each record's line, or its
   `pretty` form (time, level, message, then the fields), with a single `write`: to the standard
   output, or to the standard error for `error` and `fatal`. The other adapters are file (phase 4),
   or a worker-thread transport that moves the write off the event loop.
6. **Batching and sink** — *planned, phase 4*. The batching transport (`src/application/`) groups
   lines into bounded batches and hands each to a `BatchSink`; the Firehose sink
   (`src/infrastructure/`, exported by `./firehose`) sends them to Amazon Kinesis Data Firehose.
7. **Fallback and flush** — *planned, phase 5* ([#8](https://github.com/NicollasFrazao/logline/issues/8)).
   A failing transport can hand its records to a fallback, and a serverless handler can flush
   everything before the runtime freezes.

## Failure points

What each step is expected to do when it fails. Steps 1 to 5 are built; the phase that builds a later
step settles the details and updates its row.

| Step | Failure | What happens |
| --- | --- | --- |
| Level check | an unknown level name | refused with a `RangeError` where the logger is configured (`createLogger`, through `isLevel`), never at call time; a `LOG_LEVEL` that names no level is ignored and the logger falls back to `info` |
| Record | a field cannot be read (a getter throws) | the field is replaced by the `[Unserializable]` placeholder; the call does not throw |
| Redaction | a configured path is absent from the record | nothing to redact; the record goes on unchanged |
| Redaction | a configured path is empty or has an empty segment | refused with a `RangeError` where the redactor is created, never at call time |
| Redaction | a string looks like a URL but does not parse | kept as a string; the value patterns still apply to it |
| Serialization | a cycle, a container nested deeper than `maxDepth` | `[Circular]` or `[Truncated]` in place of that container; the record is still one valid line |
| Serialization | a getter, a `toJSON()` or a `String()` that throws, a proxy that cannot be inspected | `[Unserializable]` in place of that value; its siblings are kept |
| Serialization | a `bigint`, a non-finite number, a function or symbol, a `Buffer` | a string, `null`, left out, or `{ type: 'Buffer', length }`: the line always parses |
| Serialization | an error whose `cause` chain is longer than `maxCauseDepth`, or loops | the chain ends with `[Truncated]` or `[Circular]` |
| Serialization | a thrown value that is not an error | `{ name: 'NonError', message: String(value) }` |
| Transport | `write` throws, or `flush` or `close` rejects | caught and counted (`Logger.failureCount`); the first failure of each transport goes to the `ErrorReporter`; the other transports still receive the record, and the caller is never interrupted |
| Transport | the error reporter itself throws | contained; the caller is never interrupted |
| Batching | the buffer is full | the explicit overflow policy decides which records are dropped, or whether the caller waits |
| Sink | Firehose rejects a batch, or part of it | the failed records are retried within a limit, then handed to the fallback (phase 5) or reported |
| Flush | the process exits with records still buffered | a flush on exit, or the serverless flush of phase 5, delivers what it can before the deadline |
