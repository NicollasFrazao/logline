import { describe, expect, it } from 'vitest';

import { PLACEHOLDER } from '../../src/domain/markers.js';
import { toJson, toPlain } from '../../src/domain/safe-json.js';

function throwingGetter(): object {
  const value = { kept: 1 };

  Object.defineProperty(
    value,
    'secret',
    {
      enumerable: true,
      get() {
        throw new Error('no access');
      },
    },
  );

  return value;
}

function cyclic(): object {
  const fields: Record<string, unknown> = { user: 'ana' };
  fields.self = fields;

  return fields;
}

function nested(levels: number): object {
  let value: object = { leaf: true };

  for (let index = 0; index < levels; index += 1) {
    value = { child: value };
  }

  return value;
}

describe('toPlain', () => {
  it('writes [Circular] for a cycle in the fields', () => {
    const fields = cyclic();

    const plain = toPlain(fields);

    expect(plain).toEqual({
      user: 'ana',
      self: PLACEHOLDER.circular,
    });
  });

  it('writes [Circular] for a cycle through an array', () => {
    const list: unknown[] = [1];
    list.push(list);

    const plain = toPlain(list);

    expect(plain).toEqual([
      1,
      PLACEHOLDER.circular,
    ]);
  });

  it('does not treat a value shared by two siblings as a cycle', () => {
    const shared = { id: 1 };

    const plain = toPlain({
      first: shared,
      second: shared,
    });

    expect(plain).toEqual({
      first: { id: 1 },
      second: { id: 1 },
    });
  });

  it('writes a bigint as a string', () => {
    const plain = toPlain({ amount: 12345678901234567890n });

    expect(plain).toEqual({ amount: '12345678901234567890' });
  });

  it('drops functions, symbols and undefined from objects', () => {
    const plain = toPlain({
      kept: 1,
      run: () => 1,
      tag: Symbol('tag'),
      missing: undefined,
    });

    expect(plain).toEqual({ kept: 1 });
  });

  it('writes functions, symbols and undefined as null in arrays', () => {
    const plain = toPlain([
      () => 1,
      Symbol('tag'),
      undefined,
    ]);

    expect(plain).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('gives undefined for a value with no JSON form', () => {
    const plain = toPlain(Symbol('alone'));

    expect(plain).toBeUndefined();
  });

  it.each([
    [
      'NaN',
      Number.NaN,
    ],
    [
      'Infinity',
      Number.POSITIVE_INFINITY,
    ],
    [
      '-Infinity',
      Number.NEGATIVE_INFINITY,
    ],
  ])('writes %s as null', (
    _label,
    value,
  ) => {
    const plain = toPlain({ value });

    expect(plain).toEqual({ value: null });
  });

  it('keeps strings, finite numbers, booleans and null', () => {
    const plain = toPlain({
      text: 'a',
      count: 2,
      isOn: true,
      nothing: null,
    });

    expect(plain).toEqual({
      text: 'a',
      count: 2,
      isOn: true,
      nothing: null,
    });
  });

  it('writes a Date as an ISO string', () => {
    const plain = toPlain({ at: new Date('2026-12-16T10:00:00.000Z') });

    expect(plain).toEqual({ at: '2026-12-16T10:00:00.000Z' });
  });

  it('writes an invalid Date as null', () => {
    const plain = toPlain({ at: new Date(Number.NaN) });

    expect(plain).toEqual({ at: null });
  });

  it('writes a Map as an object', () => {
    const plain = toPlain(new Map<unknown, unknown>([
      [
        'name',
        'ana',
      ],
      [
        1,
        2n,
      ],
    ]));

    expect(plain).toEqual({
      name: 'ana',
      1: '2',
    });
  });

  it('writes a Set as an array', () => {
    const plain = toPlain(new Set([
      'a',
      'b',
    ]));

    expect(plain).toEqual([
      'a',
      'b',
    ]);
  });

  it('writes [Truncated] for a container deeper than maxDepth', () => {
    const value = nested(3);

    const plain = toPlain(
      value,
      { maxDepth: 2 },
    );

    expect(plain).toEqual({ child: { child: PLACEHOLDER.truncated } });
  });

  it('allows ten nested containers by default', () => {
    const value = nested(9);

    const plain = toJson(value);

    expect(plain).not.toContain(PLACEHOLDER.truncated);
    expect(toJson(nested(10))).toContain(PLACEHOLDER.truncated);
  });

  it('honours toJSON at any depth', () => {
    const money = { toJSON: () => '12.50 EUR' };

    const plain = toPlain({ order: { total: money } });

    expect(plain).toEqual({ order: { total: '12.50 EUR' } });
  });

  it('passes the property key to toJSON', () => {
    const plain = toPlain({
      price: {
        toJSON(key: string) {
          return key;
        },
      },
    });

    expect(plain).toEqual({ price: 'price' });
  });

  it('honours toJSON on a function', () => {
    const handler = Object.assign(
      () => 1,
      { toJSON: () => 'handler' },
    );

    const plain = toPlain({ handler });

    expect(plain).toEqual({ handler: 'handler' });
  });

  it('walks a toJSON result that returns the value itself', () => {
    const value = {
      kept: 1,
      toJSON() {
        return this;
      },
    };

    const plain = toPlain(value);

    expect(plain).toEqual({ kept: 1 });
  });

  it('writes [Unserializable] for a throwing toJSON and keeps its sibling', () => {
    const plain = toPlain({
      sibling: 'kept',
      broken: {
        toJSON() {
          throw new Error('cannot');
        },
      },
    });

    expect(plain).toEqual({
      sibling: 'kept',
      broken: PLACEHOLDER.unserializable,
    });
  });

  it('writes [Unserializable] for a toJSON whose getter throws', () => {
    const broken = {};

    Object.defineProperty(
      broken,
      'toJSON',
      {
        get() {
          throw new Error('cannot');
        },
      },
    );

    const plain = toPlain({ broken });

    expect(plain).toEqual({ broken: PLACEHOLDER.unserializable });
  });

  it('writes [Unserializable] for a throwing getter and keeps its sibling', () => {
    const plain = toPlain(throwingGetter());

    expect(plain).toEqual({
      kept: 1,
      secret: PLACEHOLDER.unserializable,
    });
  });

  it('writes [Unserializable] for an array element whose getter throws', () => {
    const list = [1];

    Object.defineProperty(
      list,
      0,
      {
        get() {
          throw new Error('no access');
        },
      },
    );

    const plain = toPlain(list);

    expect(plain).toEqual([PLACEHOLDER.unserializable]);
  });

  it('writes [Unserializable] for a proxy that throws on inspection', () => {
    const {
      proxy,
      revoke,
    } = Proxy.revocable(
      {},
      {},
    );

    revoke();

    const plain = toPlain({
      kept: 1,
      revoked: proxy,
    });

    expect(plain).toEqual({
      kept: 1,
      revoked: PLACEHOLDER.unserializable,
    });
  });

  it('writes a Buffer as its type and length', () => {
    const plain = toPlain({ body: Buffer.from('hello') });

    expect(plain).toEqual({
      body: {
        type: 'Buffer',
        length: 5,
      },
    });
  });

  it('writes a Uint8Array as its type and length', () => {
    const plain = toPlain(new Uint8Array(3));

    expect(plain).toEqual({
      type: 'Buffer',
      length: 3,
    });
  });

  it('serializes a nested error with serializeError', () => {
    const error = Object.assign(
      new Error(
        'failed',
        { cause: new Error('root') },
      ),
      { code: 'E_FAIL' },
    );

    const plain = toPlain({ err: error });

    expect(plain).toMatchObject({
      err: {
        name: 'Error',
        message: 'failed',
        code: 'E_FAIL',
        cause: {
          message: 'root',
        },
      },
    });
  });

  it('walks the raw properties of a nested error', () => {
    const error = Object.assign(
      new Error('failed'),
      { amount: 5n },
    );

    const plain = toPlain(error);

    expect(plain).toMatchObject({ amount: '5' });
  });

  it('writes [Circular] for an error that references itself', () => {
    const error = new Error('self');

    Object.assign(
      error,
      { self: error },
    );

    const plain = toPlain(error);

    expect(plain).toMatchObject({ self: PLACEHOLDER.circular });
  });

  it('cannot be polluted through an own __proto__ key', () => {
    const hostile = JSON.parse('{"__proto__": {"polluted": true}, "kept": 1}') as unknown;

    const plain = toPlain(hostile) as Record<string, unknown>;

    expect(Object.getPrototypeOf(plain)).toBe(Object.prototype);
    expect((plain as { polluted?: unknown }).polluted).toBeUndefined();

    expect(Object.hasOwn(
      plain,
      '__proto__',
    )).toBe(true);

    expect(plain.kept).toBe(1);
  });
});

describe('toJson', () => {
  it('writes a value as a JSON string', () => {
    const json = toJson({ message: 'hello' });

    expect(json).toBe('{"message":"hello"}');
  });

  it('writes null for a value with no JSON form', () => {
    const json = toJson(undefined);

    expect(json).toBe('null');
  });

  it('applies maxDepth', () => {
    const json = toJson(
      nested(2),
      { maxDepth: 1 },
    );

    expect(json).toBe('{"child":"[Truncated]"}');
  });

  const hostileInputs: readonly (readonly [string, () => unknown])[] = [
    [
      'a cycle',
      cyclic,
    ],
    [
      'a bigint',
      () => ({ value: 1n }),
    ],
    [
      'a throwing toJSON',
      () => ({
        toJSON() {
          throw new Error('cannot');
        },
      }),
    ],
    [
      'a throwing getter',
      throwingGetter,
    ],
    [
      'a deep nesting',
      () => nested(1000),
    ],
    [
      'a Buffer',
      () => Buffer.alloc(1024),
    ],
    [
      'an error with a cause cycle',
      () => {
        const error = new Error('outer');
        error.cause = error;

        return error;
      },
    ],
    [
      'a non-finite number',
      () => Number.NaN,
    ],
    [
      'a function',
      () => () => 1,
    ],
    [
      'a null-prototype object',
      () => Object.create(null) as unknown,
    ],
    [
      'a Map with object keys',
      () => new Map([
        [
          Object.create(null) as unknown,
          1,
        ],
      ]),
    ],
    [
      'a revoked proxy',
      () => {
        const {
          proxy,
          revoke,
        } = Proxy.revocable(
          {},
          {},
        );

        revoke();

        return proxy;
      },
    ],
  ];

  it.each(hostileInputs)('writes valid JSON for %s', (
    _label,
    build,
  ) => {
    const json = toJson(build());

    expect(() => JSON.parse(json) as unknown).not.toThrow();
  });
});
