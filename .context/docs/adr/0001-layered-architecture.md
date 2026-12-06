# 0001. Layered architecture: the logic of a record in plain code, I/O in adapters

- Status: accepted
- Date: 2026-12-06
- Issue: [#10](https://github.com/NicollasFrazao/logline/issues/10)

## Context

logline has rules that must be read, tested and changed without streams, files, the network or AWS
in the way: which levels pass a threshold, what a record contains, how errors and awkward values are
serialized, what redaction removes. A logger that mixes them with I/O can only test them by
capturing output, pulls Node built-ins and SDKs into code on the caller's hot path, and makes a new
transport risk the rules every transport depends on.

## Decision

- Four layers in `src/`:
  - `domain`: levels, the record, error serialization, safe JSON and redaction;
  - `application`: the `Logger`, the `Transport` and `BatchSink` ports, and the batching transport;
  - `infrastructure`: the console, file and Firehose adapters and the `AsyncLocalStorage` request
    context;
  - `http`: the request-logging middleware.
- `domain` imports nothing outside itself: no npm package and no Node built-in. `application` imports
  only `domain`. `infrastructure` and `http` import `domain` and `application`, never each other.
- The entry points (`src/index.ts`, and `src/firehose.ts` when it exists) are the composition roots
  and the public surface; no layer imports them.
- dependency-cruiser (`.dependency-cruiser.cjs`, `npm run check:architecture`) checks the rules in
  the gate, and forbids import cycles, orphan modules and devDependencies in `src/`.
- Variation points are ports with one implementation each until a second one is needed; tests use
  in-memory implementations of them.

## Alternatives considered

- **One flat `src/` folder.** Fastest to start and common for loggers, but nothing stops a Node
  built-in or an SDK from reaching the record logic, and the rules can only be tested through a
  stream.
- **Hexagonal with a package per port.** Same idea with more ceremony (several packages, several
  builds) than a library of this size needs.

## Consequences

- The record logic is unit-tested in milliseconds, with no stream or file.
- The core stays free of runtime dependencies by construction (see
  [ADR 0002](0002-no-runtime-dependency-in-the-core.md)).
- Every transport or sink needs a port and an adapter, and the entry points grow with them.
- The domain cannot use `node:` modules even where it would be convenient (`Buffer`, `util.inspect`);
  what it needs is written in plain TypeScript or passed in.
- A new layer or an exception to the rules is a new record, not a config change.
