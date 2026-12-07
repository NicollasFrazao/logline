# logline

Structured logging for Node.js services: JSON records with levels and context, request context that
follows the request through async code, redaction of sensitive data before anything is written, and
pluggable transports (console, file, and batched delivery to a sink such as Amazon Kinesis Data
Firehose).

Work in progress; the plan is in the [issues](https://github.com/NicollasFrazao/logline/issues).

## Development

Branches, commits, the version each commit type decides and how to open a pull request are in
[CONTRIBUTING.md](CONTRIBUTING.md). Before every push, run the gate; CI runs the same checks, one job
each, plus `audit` and `commitlint`. Vulnerabilities are reported privately, as
[SECURITY.md](SECURITY.md) explains.

```sh
npm ci            # also installs the commit hooks (husky)
npm run gate      # lint, typecheck, check:architecture, check:unused, check:context, check:docs, test:coverage, build
```

`npm run gate` runs every check in that order and stops at the first failure. Commit messages follow
[Conventional Commits](https://www.conventionalcommits.org/), checked by commitlint in the
`commit-msg` hook; the `pre-commit` hook runs ESLint on the staged files.

The guides, decision records and agent playbooks are in [`.context/`](.context/docs/README.md).
`AGENTS.md`, `.claude/CLAUDE.md` and `.github/copilot-instructions.md` are copies of its index: edit
`.context/docs/README.md` and run `npm run export:context`; `npm run check:context` fails while a copy
differs.

The code compiles with TypeScript 7 (the `typescript7` alias; `typecheck` and `build` run it). The
`typescript` package is TypeScript 6, because typescript-eslint, dependency-cruiser and knip need
its JavaScript API, which TypeScript 7 does not have.

## License

[MIT](LICENSE)
