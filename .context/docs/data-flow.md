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

How a log call becomes output: **record → redaction → transports**. Most of it is **planned**: today
only the level check exists (`src/domain/level.ts`). Each step below says whether it is built, and
the phase of [#1](https://github.com/NicollasFrazao/logline/issues/1) that builds it. The pull request
that builds a step updates its line here.

## The main flow

1. **Level check** — *built* (`src/domain/level.ts`). The logger compares the call's level with its
   threshold through `isEnabled`. A disabled level stops here, before any record is built: this is
   what makes it cost nothing.
2. **Record** — *planned, phase 2* (`src/domain/`). The level, the time, the message, the logger's
   bindings, the request context (phase 3, from `src/infrastructure/`) and the call's fields become
   one record. Errors are serialized with their causes.
3. **Redaction** — *planned, phase 2* (`src/domain/`). The compiled redaction rules replace or remove
   the configured paths in the record. Nothing past this step sees an unredacted value.
4. **Serialization** — *planned, phase 2* (`src/domain/`). Safe JSON turns the record into one line,
   tolerating cycles, `BigInt` and values that throw.
5. **Transports** — *planned, phases 2 and 4* (`src/application/` for the `Transport` port,
   `src/infrastructure/` for the adapters). The line goes to every transport of the logger: console
   (phase 2), file (phase 4), or a worker-thread transport that moves the write off the event loop.
6. **Batching and sink** — *planned, phase 4*. The batching transport (`src/application/`) groups
   lines into bounded batches and hands each to a `BatchSink`; the Firehose sink
   (`src/infrastructure/`, exported by `./firehose`) sends them to Amazon Kinesis Data Firehose.
7. **Fallback and flush** — *planned, phase 5* ([#8](https://github.com/NicollasFrazao/logline/issues/8)).
   A failing transport can hand its records to a fallback, and a serverless handler can flush
   everything before the runtime freezes.

## Failure points

What each step is expected to do when it fails. None of it is built yet beyond `isLevel`; the phase
that builds a step settles the details and updates its row.

| Step | Failure | What happens |
| --- | --- | --- |
| Level check | an unknown level name | refused where the logger is configured (`isLevel`), never at call time |
| Record | a field cannot be read (a getter throws) | the field is replaced by a marker; the call does not throw |
| Redaction | a configured path is absent from the record | nothing to redact; the record goes on unchanged |
| Serialization | a cycle, a `BigInt`, a huge value | safe JSON writes a placeholder for that value; the record is still one valid line |
| Transport | the stream or file write fails | the error is reported once and contained; the caller is never interrupted |
| Batching | the buffer is full | the explicit overflow policy decides which records are dropped, or whether the caller waits |
| Sink | Firehose rejects a batch, or part of it | the failed records are retried within a limit, then handed to the fallback (phase 5) or reported |
| Flush | the process exits with records still buffered | a flush on exit, or the serverless flush of phase 5, delivers what it can before the deadline |
