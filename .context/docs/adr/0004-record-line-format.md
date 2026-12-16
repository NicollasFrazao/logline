# 0004. Record line format: reserved keys first, then the flattened fields, then the error

- Status: accepted
- Date: 2026-12-16
- Issue: [#27](https://github.com/NicollasFrazao/logline/issues/27)

## Context

Every transport writes a record as one JSON line, and the tools that read those lines (log search,
Firehose consumers, `jq`) need to find the same keys in the same place. Fields come from three
sources (bindings, request context, call fields) and may use any name, including the names the record
itself needs. The line is also the most expensive part of a record to compute, and a logger with
several transports must not compute it once per transport.

## Decision

- A line is one JSON object, without a line break, in this order:
  1. `time` — the ISO 8601 time of the call, in UTC;
  2. `level` — the level's **name** (`"info"`), not its severity;
  3. `message` — the caller's text;
  4. the **fields, flattened** at the top level: the bindings first, then the request context, then
     the call's fields; a call field wins over a binding and a binding over the context, and a key
     that appears in more than one keeps its first position;
  5. `error` — the serialized error, when the call carried one.
- `time`, `level`, `message` and `error` are **reserved** (`RESERVED_KEYS` in
  `src/domain/log-record.ts`): a field with one of these names is left out of the line, and the
  record's own value wins.
- The line is computed by `LogRecord.toLine()`, once, on the first call, and the same string is
  returned to every transport.
- A child's bindings are serialized once into a fragment of the line. A record reuses that fragment
  as it is, unless a call field has the key of a binding: then the merged fields are serialized
  whole.

## Alternatives considered

- **Fields nested under a key** (`"fields": {...}`). No collision with the reserved keys, but every
  query gets longer, and most log tools expect flat records.
- **The severity as a number** (`"level": 30`). Compact and sortable, but unreadable in a terminal;
  the name is what people search for.
- **Fields winning over the reserved keys.** A caller could forge the time or the level of a record.

## Consequences

- A consumer can rely on the first three keys of every line and on `error` being last.
- A field named `time`, `level`, `message` or `error` is silently dropped from the line (it stays in
  `LogRecord.fields`); the glossary and the API docs say so.
- Changing the order or the reserved keys is a breaking change for every consumer of the lines.
