#!/usr/bin/env node
/**
 * Fails when a symbol of the package's public API has no `@example`.
 *
 * Reads the JSON that TypeDoc writes for the entry point (`npm run check:docs` runs TypeDoc with
 * `--json` first) and lists every export whose doc comment, or the comment of any of its call
 * signatures, carries no `@example` block. `@internal` exports never reach the JSON: TypeDoc runs
 * with `excludeInternal`.
 *
 * Usage: `node scripts/check-doc-examples.mjs <typedoc json>`; exit code 1 names each export.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** TypeDoc's reflection kinds that group exports instead of being one (module, namespace). */
const CONTAINER_KINDS = new Set([2, 4]);

/** Tells whether one TypeDoc comment has an `@example` block. */
function hasExampleTag(comment) {
  return (comment?.blockTags ?? []).some((tag) => tag.tag === '@example');
}

/** Tells whether an export documents an example on itself or on one of its signatures. */
function hasExample(reflection) {
  const signatures = reflection.signatures ?? [];

  return hasExampleTag(reflection.comment) || signatures.some((signature) => hasExampleTag(signature.comment));
}

/**
 * Lists the exports of a TypeDoc project that carry no `@example`.
 *
 * @param {{children?: object[]}} project - The parsed JSON output of TypeDoc.
 * @param {string} [prefix] - The path of the enclosing module or namespace, for nested exports.
 * @returns {string[]} The qualified names of the exports without an example, in TypeDoc's order.
 */
export function findExportsWithoutExample(project, prefix = '') {
  return (project.children ?? []).flatMap((reflection) => {
    const name = `${prefix}${reflection.name}`;

    if (CONTAINER_KINDS.has(reflection.kind)) {
      return findExportsWithoutExample(reflection, `${name}.`);
    }

    return hasExample(reflection) ? [] : [name];
  });
}

/**
 * Checks the TypeDoc JSON at `path`.
 *
 * @param {string} path - Where TypeDoc wrote its JSON output.
 * @returns {{ok: boolean, messages: string[]}} The outcome and what to print.
 */
export function run(path) {
  const missing = findExportsWithoutExample(JSON.parse(readFileSync(path, 'utf8')));

  if (missing.length === 0) {
    return { ok: true, messages: ['Every export of the public API has an @example.'] };
  }

  return {
    ok: false,
    messages: [
      'These exports of the public API have no @example, with code a consumer can paste:',
      ...missing.map((name) => `  - ${name}`),
    ],
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const path = process.argv[2];

  if (path === undefined) {
    console.error('Usage: node scripts/check-doc-examples.mjs <typedoc json>');
    process.exit(2);
  }

  const { ok, messages } = run(path);

  (ok ? console.log : console.error)(messages.join('\n'));
  process.exitCode = ok ? 0 : 1;
}
