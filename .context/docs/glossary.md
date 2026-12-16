---
type: doc
name: glossary
description: The vocabulary of the domain and the abbreviations allowed in code
category: glossary
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Glossary

Use these words in code, tests, logs and docs, with this meaning. A change that introduces a concept
adds its row here in the same pull request.

## Domain

| Term | Meaning |
| --- | --- |
| **level** | How severe a record is: `trace`, `debug`, `info`, `warn`, `error` or `fatal`, each with a numeric severity (10 to 60). The type is `LogLevel`. Avoid "priority" and "log type". |
| **severity** | The number behind a level (`LEVEL_SEVERITY`); a higher number is more severe. Compare severities, never level names. |
| **threshold** | The least severe level a logger or transport accepts; a record passes when its severity is at least the threshold's (`isEnabled`). Avoid "min level" and "filter level". |
| **record** | One log entry (`LogRecord`, `src/domain/log-record.ts`): the time (ISO 8601), the level, the message, the fields (the logger's bindings, the request context and the call's fields, merged and redacted) and, when the call carried one, the serialized error. It is frozen and shared by every transport; `toLine()` gives it as one JSON line, computed once ([ADR 0004](adr/0004-record-line-format.md)). Avoid "event", "entry" and "line" for the object itself; a line is the record once serialized. |
| **reserved key** | A key the line of a record writes itself: `time`, `level`, `message`, `error` (`RESERVED_KEYS`). A field with one of these names is left out of the line. |
| **serialized error** | The plain object that stands for an error in a record (`SerializedError`, built by `serializeError`): name, message, stack, code, the other own enumerable properties and the chain of causes. A thrown value that is not an error becomes `{ name: 'NonError', message }`. |
| **placeholder** | A fixed string written in place of a value that cannot be serialized as it is (`PLACEHOLDER`): `[Circular]`, `[Truncated]`, `[Unserializable]` or, for a redacted value, `[REDACTED]`. The module is `src/domain/markers.ts`. |
| **binding** | A key and value attached to a logger by `child(bindings)` and copied onto every record it writes; a child logger adds its own bindings to its parent's, its own winning on the same key. Bindings are redacted and serialized once, when the child is created (`SerializedBindings`). A call field wins over a binding, a binding over the request context. Avoid "context" for these: context is the request context. |
| **request context** | The values that follow one request through async code (`AsyncLocalStorage`) and are added to every record written while serving it. |
| **context source** | The port through which a logger reads the ambient fields of each record, such as the request context (`ContextSource`, `src/application/context-source.ts`); it gives the fields, or `undefined` outside a context. Read only for a record that passes the threshold. |
| **clock** | The port that gives a logger the current time (`Clock`, `src/application/clock.ts`), so that the domain and the application never read the system clock; injected, and a fixed clock in tests. |
| **redaction** | Censoring the sensitive values of a record before any transport sees it, by key (a key whose normalised form, lower case without `-` and `_`, contains a rule's: `X-Api-Key` matches `apikey`), by path (`user.email`, `headers.*.token`) and by value pattern (e-mail addresses, bearer tokens, JWTs, card numbers that pass the Luhn check, the credentials and sensitive parameters of a URL). The rules are compiled once into a **redactor** (`createRedactor`), which walks the plain tree of `toPlain` and copies only the branches it changes. Avoid "masking" and "scrubbing". |
| **censor mode** | How redaction writes a censored value (the `censor` option of `createRedactor`): `full` writes `[REDACTED]`, `partial` writes `[REDACTED]` followed by the last four characters of a value longer than eight. |
| **transport** | Where records go: an object with its own threshold that receives each redacted record synchronously and writes it (console, file, worker thread, batching), with optional `flush()` and `close()`. The port is `Transport` (`src/application/transport.ts`); a transport that throws is caught, counted and reported once on the logger's **error reporter** (`ErrorReporter`). Avoid "appender", "sink" and "handler" for it. |
| **sink** | The destination behind the batching transport, which receives whole batches (`BatchSink`), such as Firehose. A transport writes records; a sink receives batches. |
| **batch** | A bounded group of serialized records delivered to a sink in one call. |
| **overflow policy** | What a bounded buffer does when it is full: which records are dropped, or whether the caller waits. Always explicit. |
| **flush** | Delivering everything a transport or sink still holds, on demand or before the process exits. |
| **entry point** | A path the package exports: `@nicollasfrazao/logline` and `@nicollasfrazao/logline/firehose`. |

## Abbreviations allowed in names

Allowed in identifiers: `id`, `url`, `json`. Anything else is spelled out.

- `http` — the protocol and the `src/http` layer; spelled out it would not be recognised.
- `aws` — the provider, as in the AWS SDK.
