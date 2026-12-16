# Architecture decision records

One file per decision that shaped the code and would be expensive to reverse. Each says what was
decided, what else was considered, and what it costs. A superseded record stays, marked as such.

New records copy [TEMPLATE.md](TEMPLATE.md), take the next number, and add their row here in the
same pull request.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-layered-architecture.md) | Layered architecture, enforced by dependency-cruiser in the gate | Accepted |
| [0002](0002-no-runtime-dependency-in-the-core.md) | No runtime dependency in the core; the AWS SDK is an optional peer of the `./firehose` entry point | Accepted |
| [0003](0003-redaction-runs-before-transports-on-a-copy.md) | Redaction runs before transports, on a copy | Accepted |
| [0004](0004-record-line-format.md) | Record line format: `time`, `level`, `message`, the flattened fields, then `error`; the reserved keys win | Accepted |
