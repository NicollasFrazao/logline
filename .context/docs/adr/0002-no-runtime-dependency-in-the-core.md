# 0002. No runtime dependency in the core; the AWS SDK is an optional peer of the `./firehose` entry point

- Status: accepted
- Date: 2026-12-06
- Issue: [#1](https://github.com/NicollasFrazao/logline/issues/1)

## Context

A logger is installed in every service of a system and loaded before almost anything else. Each
runtime dependency it brings is code every one of those services downloads, audits, loads at start-up
and patches when a vulnerability is found, and a version it can conflict with. Most of what logline
does (levels, records, JSON, redaction, console and file output, the request context, worker threads)
needs nothing beyond Node.js. The exception is delivery to Amazon Kinesis Data Firehose, which needs
the AWS SDK: a large package that only the services shipping logs to Firehose want, and that many of
them already have, often at a version of their own choosing.

## Decision

- `package.json` has **no `dependencies`**. Everything exported by `@nicollasfrazao/logline` uses only
  the package's own code and Node.js built-ins.
- The Firehose sink lives behind a second entry point, `@nicollasfrazao/logline/firehose`
  (`src/firehose.ts`, an `exports` entry `./firehose`). It is the only code that imports the AWS SDK
  (`@aws-sdk/client-firehose`).
- The AWS SDK is a `peerDependency` marked optional in `peerDependenciesMeta`, so installing logline
  never installs it, and a service that does not import `./firehose` never needs it. It is also a
  devDependency, for the tests and the build.
- `src/index.ts` never imports `src/firehose.ts` or anything that imports the SDK: loading the main
  entry point never loads the AWS SDK.
- dependency-cruiser already forbids devDependencies in `src/`. When the Firehose adapter lands, its
  pull request adds a rule that allows the AWS SDK only from the Firehose adapter and `src/firehose.ts`.
- A new runtime dependency needs a new record that supersedes or amends this one.

## Alternatives considered

- **The AWS SDK as a regular dependency.** Simplest to use, but every service would install and audit
  it, including those that never send a record to Firehose.
- **A separate package for the Firehose sink.** Clean dependency boundaries, but two packages to
  version, release and keep compatible, for one adapter.
- **Small helper packages in the core** (a fast JSON serializer, a redaction library). They would save
  code, but each brings its own dependency tree and its own release cycle into every service, and the
  project is written from scratch.

## Consequences

- Installing logline adds one package with no transitive dependencies; `npm audit --omit=dev` on a
  service sees nothing new from it.
- Serialization, redaction and the rest are written and tested here, and their performance is ours
  to measure (phase 7).
- Firehose users install the AWS SDK themselves, and the `./firehose` documentation must say so.
- `package.json` must keep `dependencies` empty; a pull request that adds one is refused unless it
  brings a new record.
