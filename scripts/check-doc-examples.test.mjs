import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Application, TSConfigReader } from 'typedoc';
import { afterEach, describe, expect, it } from 'vitest';
import { findExportsWithoutExample, run } from './check-doc-examples.mjs';

/** A TypeDoc comment with the given block tags. */
function comment(...tags) {
  return { summary: [{ kind: 'text', text: 'Does something.' }], blockTags: tags.map((tag) => ({ tag, content: [] })) };
}

describe('findExportsWithoutExample', () => {
  it('accepts exports whose comment has an @example', () => {
    const project = { children: [{ name: 'LEVELS', kind: 32, comment: comment('@example') }] };

    expect(findExportsWithoutExample(project)).toEqual([]);
  });

  it('reads a function example from its signature', () => {
    const project = { children: [{ name: 'isLevel', kind: 64, signatures: [{ comment: comment('@example') }] }] };

    expect(findExportsWithoutExample(project)).toEqual([]);
  });

  it('names every export without one, in order', () => {
    const project = {
      children: [
        { name: 'Level', kind: 2097152, comment: comment('@remarks') },
        { name: 'withExample', kind: 64, signatures: [{ comment: comment('@example') }] },
        { name: 'isLevel', kind: 64, signatures: [{ comment: comment() }] },
        { name: 'undocumented', kind: 32 },
      ],
    };

    expect(findExportsWithoutExample(project)).toEqual(['Level', 'isLevel', 'undocumented']);
  });

  it('looks inside modules and namespaces, and qualifies the name', () => {
    const project = { children: [{ name: 'firehose', kind: 2, children: [{ name: 'Sink', kind: 128, comment: comment() }] }] };

    expect(findExportsWithoutExample(project)).toEqual(['firehose.Sink']);
  });

  it('accepts a project that exports nothing', () => {
    expect(findExportsWithoutExample({})).toEqual([]);
  });
});

describe('run over TypeDoc output', () => {
  let directory;

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  /** Writes `source` as the entry point of a fixture package and returns TypeDoc's JSON path. */
  async function document(source) {
    directory = mkdtempSync(join(tmpdir(), 'logline-docs-'));
    writeFileSync(join(directory, 'index.ts'), source);
    writeFileSync(
      join(directory, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { strict: true, module: 'NodeNext', target: 'ES2023' }, include: ['index.ts'] }),
    );

    const app = await Application.bootstrap({
      entryPoints: [join(directory, 'index.ts')],
      tsconfig: join(directory, 'tsconfig.json'),
      excludeInternal: true,
      logLevel: 'Error',
    }, [new TSConfigReader()]);
    const project = await app.convert();
    const path = join(directory, 'api.json');

    await app.generateJson(project, path);

    return path;
  }

  it('fails on an export without @example', async () => {
    const path = await document('/** Doubles a number. */\nexport function double(value: number): number {\n  return value * 2;\n}\n');

    expect(run(path)).toEqual({ ok: false, messages: [expect.any(String), '  - double'] });
  });

  it('passes once the example is added', async () => {
    const path = await document(
      '/**\n * Doubles a number.\n *\n * @example\n * ```ts\n * double(2); // 4\n * ```\n */\n'
        + 'export function double(value: number): number {\n  return value * 2;\n}\n',
    );

    expect(run(path).ok).toBe(true);
  });

  it('ignores an @internal export, which TypeDoc leaves out', async () => {
    const path = await document('/**\n * Doubles a number.\n *\n * @internal\n */\nexport const double = (value: number): number => value * 2;\n');

    expect(run(path).ok).toBe(true);
  });
}, 60_000);
