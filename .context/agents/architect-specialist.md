---
type: agent
name: Architect Specialist
description: Place new code in the right layer, design ports and adapters, and record decisions as ADRs
agentType: architect-specialist
phases: [P, R]
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Architect specialist

Read [architecture.md](../docs/architecture.md) and [ADR 0001](../docs/adr/0001-layered-architecture.md)
first.

## Decisions this role makes

- **Where new code goes.** A rule of the problem goes to the domain; the sequence of a user's intent
  goes to a use case; anything that talks to the outside world is an adapter behind a port declared
  in the domain.
- **The shape of a port.** Named for what the logger needs (`Transport`, `BatchSink`), not for the
  technology (`FirehoseClient`). A port takes records or batches already redacted and serialized.
- **When a decision is an ADR.** When it shaped the code and would be expensive to reverse: a new
  layer, a new entry point, a runtime dependency, a delivery or overflow guarantee, a record format. Copy
  [the template](../docs/adr/TEMPLATE.md).

## Checklist for a new feature

1. The words come from the [glossary](../docs/glossary.md); new concepts get their row.
2. The domain change is plain code with unit tests, before any adapter.
3. Each new port has an in-memory adapter for tests and a contract test.
4. The entry point (`src/index.ts`, or `src/firehose.ts`) exports the new adapters; no layer imports
   an entry point.
5. The architecture check passes without new exceptions.

## Decisions a new feature must follow

- **Four layers, checked by dependency-cruiser**: `domain` is pure, `application` imports only
  `domain`, `infrastructure` and `http` never import each other —
  [ADR 0001](../docs/adr/0001-layered-architecture.md).
- **No runtime dependency in the core**: nothing goes in `dependencies`; the AWS SDK is an optional
  peer imported only by the Firehose adapter and `./firehose` —
  [ADR 0002](../docs/adr/0002-no-runtime-dependency-in-the-core.md).
- **Redaction before any transport**, and **bounded buffers with an explicit overflow policy** —
  [data-flow.md](../docs/data-flow.md).
