import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { PLACEHOLDER } from '../../src/domain/markers.js';
import { isError, safeString, serializeError } from '../../src/domain/serialize-error.js';

function chainOf(length: number): Error {
  let error = new Error('cause 0');

  for (let index = 1; index < length; index += 1) {
    error = new Error(
      `cause ${String(index)}`,
      { cause: error },
    );
  }

  return error;
}

function depthOfCauses(serialized: unknown): number {
  let depth = 0;
  let current = (serialized as { cause?: unknown }).cause;

  while (
    typeof current === 'object'
    && current !== null
  ) {
    depth += 1;
    current = (current as { cause?: unknown }).cause;
  }

  return depth;
}

describe('serializeError', () => {
  it('keeps the name, message and stack of an error', () => {
    const error = new TypeError('bad input');

    const serialized = serializeError(error);

    expect(serialized).toMatchObject({
      name: 'TypeError',
      message: 'bad input',
      stack: error.stack,
    });
  });

  it('keeps the code of an error when present', () => {
    const error = Object.assign(
      new Error('missing'),
      { code: 'ENOENT' },
    );

    const serialized = serializeError(error);

    expect(serialized.code).toBe('ENOENT');
  });

  it('leaves out the code of an error without one', () => {
    const serialized = serializeError(new Error('plain'));

    expect(Object.hasOwn(
      serialized,
      'code',
    )).toBe(false);
  });

  it('keeps the other own enumerable properties raw', () => {
    const payload = { orderId: 7 };

    const error = Object.assign(
      new Error('failed'),
      { payload },
    );

    const serialized = serializeError(error);

    expect(serialized.payload).toBe(payload);
  });

  it('follows the cause chain', () => {
    const error = new Error(
      'outer',
      { cause: new RangeError('inner') },
    );

    const serialized = serializeError(error);

    expect(serialized.cause).toMatchObject({
      name: 'RangeError',
      message: 'inner',
    });
  });

  it('writes [Truncated] after maxCauseDepth causes', () => {
    const error = chainOf(10);

    const serialized = serializeError(
      error,
      { maxCauseDepth: 3 },
    );

    expect(depthOfCauses(serialized)).toBe(3);
    expect(JSON.stringify(serialized)).toContain(PLACEHOLDER.truncated);
  });

  it('follows five causes by default', () => {
    const error = chainOf(10);

    const serialized = serializeError(error);

    expect(depthOfCauses(serialized)).toBe(5);
  });

  it('keeps a whole chain shorter than the limit', () => {
    const error = chainOf(3);

    const serialized = serializeError(error);

    expect(depthOfCauses(serialized)).toBe(2);
    expect(JSON.stringify(serialized)).not.toContain(PLACEHOLDER.truncated);
  });

  it('writes [Circular] for a cause that loops back', () => {
    const outer = new Error('outer');

    const inner = new Error(
      'inner',
      { cause: outer },
    );

    outer.cause = inner;

    const serialized = serializeError(outer);

    expect(serialized.cause).toMatchObject({
      message: 'inner',
      cause: PLACEHOLDER.circular,
    });
  });

  it('keeps a cause that is not an error raw', () => {
    const cause = { reason: 'timeout' };

    const serialized = serializeError(new Error(
      'outer',
      { cause },
    ));

    expect(serialized.cause).toBe(cause);
  });

  it.each([
    [
      'a string',
      'boom',
      'boom',
    ],
    [
      'a number',
      42,
      '42',
    ],
    [
      'undefined',
      undefined,
      'undefined',
    ],
    [
      'null',
      null,
      'null',
    ],
    [
      'a plain object',
      { message: 'looks like an error' },
      '[object Object]',
    ],
  ])('gives a NonError for %s', (
    _label,
    value,
    message,
  ) => {
    const serialized = serializeError(value);

    expect(serialized).toEqual({
      name: 'NonError',
      message,
    });
  });

  it('gives [Unserializable] as the message of a value String() cannot convert', () => {
    const value = Object.create(null) as object;

    const serialized = serializeError(value);

    expect(serialized).toEqual({
      name: 'NonError',
      message: PLACEHOLDER.unserializable,
    });
  });

  it('recognises an error from another realm', () => {
    const foreign = runInNewContext('new TypeError("elsewhere")') as unknown;

    const serialized = serializeError(foreign);

    expect(serialized).toMatchObject({
      name: 'TypeError',
      message: 'elsewhere',
    });
  });

  it('writes [Unserializable] for a property whose getter throws', () => {
    const error = new Error('outer');

    Object.defineProperty(
      error,
      'details',
      {
        enumerable: true,
        get() {
          throw new Error('no access');
        },
      },
    );

    const serialized = serializeError(error);

    expect(serialized.details).toBe(PLACEHOLDER.unserializable);
  });

  it('falls back when the name and message are not strings', () => {
    const error = new Error('replaced');

    Object.defineProperty(
      error,
      'name',
      { value: 12 },
    );

    Object.defineProperty(
      error,
      'message',
      { value: 34 },
    );

    const serialized = serializeError(error);

    expect(serialized).toMatchObject({
      name: 'Error',
      message: '34',
    });
  });

  it('writes an empty message when the message is undefined', () => {
    const error = new Error('replaced');

    Object.defineProperty(
      error,
      'message',
      { value: undefined },
    );

    const serialized = serializeError(error);

    expect(serialized.message).toBe('');
  });

  it('leaves out a stack that is not a string', () => {
    const error = new Error('no stack');

    Object.defineProperty(
      error,
      'stack',
      { value: undefined },
    );

    const serialized = serializeError(error);

    expect(Object.hasOwn(
      serialized,
      'stack',
    )).toBe(false);
  });

  it('copies an own __proto__ key without changing the prototype', () => {
    const error = new Error('hostile');

    Object.defineProperty(
      error,
      '__proto__',
      {
        value: { polluted: true },
        enumerable: true,
      },
    );

    const serialized = serializeError(error);

    expect(Object.getPrototypeOf(serialized)).toBe(Object.prototype);

    expect(Object.hasOwn(
      serialized,
      '__proto__',
    )).toBe(true);
  });

  it('skips the properties of a proxy whose keys cannot be listed', () => {
    const error = new Proxy(
      new Error('trapped'),
      {
        ownKeys() {
          throw new Error('no keys');
        },
      },
    );

    const serialized = serializeError(error);

    expect(serialized.message).toBe('trapped');
  });
});

describe('isError', () => {
  it('rejects a revoked proxy instead of throwing', () => {
    const {
      proxy,
      revoke,
    } = Proxy.revocable(
      {},
      {},
    );

    revoke();

    const result = isError(proxy);

    expect(result).toBe(false);
  });
});

describe('safeString', () => {
  it('converts a symbol', () => {
    const text = safeString(Symbol('tag'));

    expect(text).toBe('Symbol(tag)');
  });
});
