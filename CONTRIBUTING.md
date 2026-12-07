# Contributing

Thanks for taking the time. logline is small on purpose: a record never reaches a transport before
redaction, logging never throws or grows memory without limit, and the code is something a reviewer
can read in one sitting.

The full rules are in [`.context/docs/development-conventions.md`](.context/docs/development-conventions.md).
This page is the short version.

## Setup

Node.js 22 or later, and npm.

```bash
npm ci    # installs the dependencies and the git hooks
```

No AWS account is needed to develop: the tests fake every sink.

## Branches

`master` is the default branch and is never pushed to directly. Branch from it, named by the kind of
change:

| Prefix | For |
| --- | --- |
| `feat/` | a new capability |
| `fix/` | a defect |
| `docs/` | documentation only |
| `refactor/` | a structural change with no behaviour change |
| `chore/` | maintenance, dependencies |
| `test/` | tests only |
| `ci/` | workflows |

## Commits

[Conventional Commits](https://www.conventionalcommits.org/) with a lower-case description, checked
by commitlint in the `commit-msg` hook and, in CI, on every commit of a pull request:

```
fix(redaction): redact the cause of a wrapped error

The cause of an error was serialized as it came, so a secret in the
cause's message reached the transport. It now goes through the same
redaction paths as the error itself.

Closes #42
```

**The commit type is the version**:

| Type | Release |
| --- | --- |
| `feat` | minor |
| `fix`, `perf`, `refactor` | patch |
| `!` after the type, or a `BREAKING CHANGE:` footer | major |
| `docs`, `test`, `build`, `ci`, `chore`, `style` | none |

Use `!` only when a service using logline has to change: the public API, the shape of a record, a
level's severity.

## Before pushing: the gate

```bash
npm run gate
```

It runs `lint`, `typecheck`, `check:architecture`, `check:unused`, `check:context`, `check:docs`,
`test:coverage` and `build`, one after the other, and stops at the first failure. They are the CI jobs, with `audit`
and `commitlint` on top: if the gate passes locally, CI passes. What each check catches is in
[`.context/docs/tooling.md`](.context/docs/tooling.md).

A rule is fixed in the code, never silenced, and coverage stays at or above 80% on all four metrics.

## Pull requests

- Small, one concern each. A refactor and a behaviour change are two pull requests.
- The title follows Conventional Commits: pull requests are squash-merged and the title becomes the
  commit, so it decides the version.
- Fill in the template. Verification states **results** ("18/18 tests, coverage 100/100/100/100"),
  not "tested".
- Link the issue with an English closing keyword: `Closes #12`, `Fixes #12` or `Resolves #12`. Other
  words, other languages and a pasted URL do not link, and the issue stays open without anyone
  noticing.
- A change to redaction, serialization or a buffer needs a test that fails without the change.

## Language

Code, comments, docs, commits, issues and pull requests are in English.

## Security

Report vulnerabilities privately, as [SECURITY.md](SECURITY.md) explains; never in a public issue.

## Repository settings (maintainers)

On GitHub:

- **`default-branch` ruleset on `master`**: require a pull request; require the status checks
  `lint`, `typecheck`, `architecture`, `unused`, `test`, `build`, `audit`, `context`, `commitlint`,
  `CodeQL (javascript-typescript)` and `CodeQL (actions)`; block force pushes; require linear
  history. Renaming a CI job breaks its required check: update the ruleset in the same change.
- **Code security**: enable secret scanning, push protection, Dependabot alerts and private
  vulnerability reporting (used by [SECURITY.md](SECURITY.md)).
