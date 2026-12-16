# 0003. Redaction runs before transports, on a copy

- Status: accepted
- Date: 2026-12-16
- Issue: [#27](https://github.com/NicollasFrazao/logline/issues/27)

## Context

A record is built from values the caller still owns: the call's fields, the logger's bindings, the
request context and a thrown error. Any of them can hold a secret (a password, a token, a cookie, an
e-mail address). A logger has several transports, and each may write the record somewhere different
(the console, a file, a worker thread, Firehose). If each transport redacted on its own, one that
forgot, or one added later, would leak; and if redaction censored the caller's objects in place, the
caller would find its own data changed after logging it.

## Decision

- The `Logger` (`src/application/logger.ts`) redacts every record **before** handing it to any
  transport. A `Transport` only ever sees a redacted record; no transport redacts.
- Redaction runs on the plain tree that `toPlain` makes of the caller's values, never on the values
  themselves: the caller's objects are never mutated. The redactor copies only the branches it
  changes.
- What is redacted, and when:
  - the **bindings**, once, when `child(bindings)` is called; the result is kept and reused by every
    record of that child;
  - the **request context** and the **call's fields**, once per record, merged into one tree;
  - the **error**, once per record, after `serializeError`, under the key `error` so that a path rule
    such as `error.code` applies to it.
- The message is not redacted: it is the caller's text, not data.
- The redactor is injected (`LoggerOptions.redactor`); `createRedactor()` with the default rules is
  used when none is given.
- The record handed to the transports is frozen all the way down: the record, its `fields` and
  every nested object and array in them, and its `error`. The bindings of a child are frozen the
  same way when the child is created. So one transport cannot change what the next one receives,
  nor what a later record of the same child carries. Freezing in place is safe because these are
  the redactor's fresh copies, never the caller's objects.

## Alternatives considered

- **Each transport redacts.** Redaction would run once per transport instead of once per record, and
  a transport that skips it leaks.
- **Redacting the caller's objects in place.** No copy, but the caller's data changes behind its back,
  and a frozen object makes the logger throw.
- **Redacting the serialized line with patterns.** Cheap, but a key rule cannot be applied to a string
  reliably, and a path rule not at all.

## Consequences

- A new transport is safe by construction: it cannot receive an unredacted value.
- Bindings cost nothing per record after the child is created.
- Every record pays one `toPlain` and one redaction walk of its fields; the cost is measured in
  phase 7.
- A later change that adds a value to the record (a new source of fields) must route it through the
  redactor before the record is built.
