# logline: context index

The knowledge base of this repository, for people and for coding agents. Start with the project
overview, then open the guide the task needs.

## Mandatory for anyone editing this repository

**Before editing any file, read [`development-conventions.md`](/.context/docs/development-conventions.md).**
It is the normative file: the quality gate to run before every commit, the layer rules, the
documentation and readability rules the linters enforce, commits and branches, and the language
everything is written in. Its rules are commands, not background reading.

Two more readings, each with the moment it applies:

- **before adding a module, or an import between layers** —
  [`architecture.md`](/.context/docs/architecture.md), section "Layers", and
  [ADR 0001](/.context/docs/adr/0001-layered-architecture.md);
- **before naming anything in the domain** — [`glossary.md`](/.context/docs/glossary.md): the
  word to use for each concept, and the ones to avoid.

- **before adding a dependency, or touching the `./firehose` entry point** —
  [ADR 0002](/.context/docs/adr/0002-no-runtime-dependency-in-the-core.md): the core has no runtime
  dependency, and the AWS SDK is an optional peer used only by `./firehose`;
- **before changing what a record carries or where it goes** —
  [`data-flow.md`](/.context/docs/data-flow.md): redaction runs before any transport sees a record.

> **This file is the source of the agent surfaces.** `AGENTS.md`, `.claude/CLAUDE.md` and
> `.github/copilot-instructions.md` are byte-for-byte copies of `.context/docs/README.md`, written by
> `npm run export:context` and verified by `npm run check:context` (in the gate, and the `context` CI
> job).
> Edit this file, never a copy. The rules themselves are not copied into the surfaces: they live in
> `development-conventions.md`, one hop away, so there is a single place to change them.

## Guides

| Guide | What it answers |
| --- | --- |
| [Project overview](/.context/docs/project-overview.md) | What logline does, for whom, and in which phases it is built |
| [Architecture](/.context/docs/architecture.md) | Layers and their dependency rules, where each kind of code goes |
| [Development conventions](/.context/docs/development-conventions.md) | **Normative.** Quality gate, layer rules, doc comments, public API docs, readability, commits, branches, PRs, language |
| [Development workflow](/.context/docs/development-workflow.md) | Setup, day-to-day commands, recipes |
| [Testing strategy](/.context/docs/testing-strategy.md) | Test types, the coverage gate, what each change must test |
| [Glossary](/.context/docs/glossary.md) | Domain vocabulary and allowed abbreviations |
| [Security](/.context/docs/security.md) | The rules every change follows, the checks that guard them, how to report a vulnerability |
| [Tooling](/.context/docs/tooling.md) | Every script, hook and CI job, and what each one catches |
| [Data flow](/.context/docs/data-flow.md) | How a record moves from the call to the transports, and where it can fail |
| [Technical debt](/.context/docs/tech-debt.md) | Known gaps, with the reason they are still open |
| [Decision records](/.context/docs/adr/README.md) | Why the code is organised the way it is |

## Agents and skills

Playbooks tailored to this repository, for agents that support them:

- [`agents/architect-specialist.md`](/.context/agents/architect-specialist.md), [`agents/code-reviewer.md`](/.context/agents/code-reviewer.md), [`agents/test-writer.md`](/.context/agents/test-writer.md)
- [`skills/code-review`](/.context/skills/code-review/SKILL.md), [`skills/commit-message`](/.context/skills/commit-message/SKILL.md), [`skills/context-refresh`](/.context/skills/context-refresh/SKILL.md), [`skills/test-generation`](/.context/skills/test-generation/SKILL.md)

## Repository map

- `src/domain/` — levels, error serialization, safe JSON, redaction and the record.
  Imports nothing outside itself: no npm package, no Node built-in
- `src/application/` — the `Logger` and its `Transport`, `Clock` and `ContextSource` ports; batching
  over a `BatchSink` port planned; imports only `domain`
- `src/infrastructure/` — the console transport and the system clock; the file and Firehose
  adapters and the `AsyncLocalStorage` request context planned; imports `domain` and
  `application`, never `http`
- `src/http/` — (planned) request-logging middleware; imports `domain` and `application`, never
  `infrastructure`
- `src/index.ts` — the package entry point (`@nicollasfrazao/logline`) and composition root:
  `createLogger`, which alone reads the environment, and the re-exports of the public API
- `test/` — Vitest unit tests, mirroring `src/`
- `eslint-rules/` — the local ESLint rules and their tests (the `tooling` test project)
- `scripts/` — developer tooling (`npm run export:context` / `check:context`) and its tests
- `.husky/` — the `pre-commit` and `commit-msg` hooks
- `.context/` — this knowledge base; decision records in `.context/docs/adr/`
- `.github/` — the Copilot surface, Dependabot, CODEOWNERS, the pull request template and the issue
  forms; the workflows (`ci.yml`, `codeql.yml`, `pipeline.yml`) in `.github/workflows/`
- `CONTRIBUTING.md`, `SECURITY.md` — how to contribute, and how to report a vulnerability
