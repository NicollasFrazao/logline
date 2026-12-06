---
type: skill
name: Commit Message
description: Write a Conventional Commits message that passes commitlint and states the right version bump. Use when committing in this repository
skillSlug: commit-message
phases: [E, C]
generated: 2026-12-06
status: filled
scaffoldVersion: "2.0.0"
---

# Commit message

Format, checked by commitlint (`@commitlint/config-conventional`) in the `commit-msg` hook and in CI:

```
type(scope): imperative summary in lower case, no period

Why the change was needed and what it does, wrapped at 72 columns (no body line over 100).

Closes #4
```

- **type decides the version**: `feat` (minor), `fix` / `perf` / `refactor` (patch), `!` or a
  `BREAKING CHANGE:` footer (major); `docs`, `test`, `build`, `ci`, `chore`, `style` release nothing.
- **scope** is optional and names an area of this repository.
  Scopes in use: `domain`, `application`, `infrastructure`, `http`, `firehose`, `lint`, `context`,
  `ci`, `deps`. Leave the scope out when a change spans several areas.
- The body explains why; the diff already shows what.
- The closing keyword is in English (`Closes #4`); a stacked pull request links its issue in the PR
  body only.
- English only. One concern per commit.

Examples:

```
feat(domain): redact nested paths in error causes
fix(infrastructure): keep the file transport open after a rotation error
build: check the layer rules in the gate
docs(context): describe bindings in the glossary
```
