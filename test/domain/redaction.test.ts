import { describe, expect, it } from 'vitest';

import { PLACEHOLDER } from '../../src/domain/markers.js';
import { DEFAULT_REDACTED_KEYS, createRedactor } from '../../src/domain/redaction.js';
import { toPlain } from '../../src/domain/safe-json.js';
import type { JsonValue } from '../../src/domain/safe-json.js';

const REDACTED = PLACEHOLDER.redacted;

const SECRET = 's3cr3t-value-123';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';

const LUHN_VALID_CARD = '4242 4242 4242 4242';

const LUHN_INVALID_CARD = '4242 4242 4242 4241';

function deepFreeze<T>(value: T): T {
  if (value instanceof Object) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

function allStrings(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }

  if (
    typeof value === 'object'
    && value !== null
  ) {
    return Object.values(value).flatMap(allStrings);
  }

  return [];
}

/** Writes a normalised key in the casings and separator forms a caller may use. */
function keyForms(key: string): string[] {
  const words: Record<string, string[]> = {
    accesstoken: [
      'access',
      'token',
    ],
    refreshtoken: [
      'refresh',
      'token',
    ],
    apikey: [
      'api',
      'key',
    ],
    'set-cookie': [
      'set',
      'cookie',
    ],
    creditcard: [
      'credit',
      'card',
    ],
  };

  const parts = words[key] ?? [key];
  const capitalised = parts.map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`);

  return [
    parts.join(''),
    parts.join('').toUpperCase(),
    parts.join('_'),
    parts.join('-'),
    capitalised.join('-'),
    parts.join('_').toUpperCase(),
    `${parts[0] ?? ''}${capitalised.slice(1).join('')}`,
    `x-${capitalised.join('-')}`,
    `user${capitalised.join('')}`,
  ];
}

describe('createRedactor by key', () => {
  it('redacts a nested secret in an array of objects', () => {
    const redactor = createRedactor();

    const result = redactor.redact({
      users: [
        {
          name: 'ana',
          credentials: [{ password: SECRET }],
        },
        { name: 'bia' },
      ],
    });

    expect(result).toEqual({
      users: [
        {
          name: 'ana',
          credentials: [{ password: REDACTED }],
        },
        { name: 'bia' },
      ],
    });
  });

  it.each(DEFAULT_REDACTED_KEYS.flatMap((key) => keyForms(key).map((form) => [
    key,
    form,
  ])))('redacts the default key %s written as %s', (
    _key,
    form,
  ) => {
    const redactor = createRedactor();

    const result = redactor.redact({
      outer: { [form]: SECRET },
      [form]: SECRET,
    });

    expect(result).toEqual({
      outer: { [form]: REDACTED },
      [form]: REDACTED,
    });
  });

  it('censors a whole object or number under a sensitive key', () => {
    const redactor = createRedactor();

    const result = redactor.redact({
      token: { value: SECRET },
      cvv: 123,
    });

    expect(result).toEqual({
      token: REDACTED,
      cvv: REDACTED,
    });
  });

  it('adds keys to the defaults', () => {
    const redactor = createRedactor({ keys: ['ssn'] });

    const result = redactor.redact({
      user_SSN: '123-45-6789',
      password: SECRET,
    });

    expect(result).toEqual({
      user_SSN: REDACTED,
      password: REDACTED,
    });
  });

  it('turns the defaults off', () => {
    const redactor = createRedactor({
      defaults: false,
      keys: ['pin'],
    });

    const result = redactor.redact({
      password: SECRET,
      pin: '1234',
      contact: 'ana@example.com',
    });

    expect(result).toEqual({
      password: SECRET,
      pin: REDACTED,
      contact: 'ana@example.com',
    });
  });

  it('redacts nothing when the defaults are off and no rule is given', () => {
    const redactor = createRedactor({ defaults: false });
    const input = deepFreeze({ password: SECRET });

    expect(redactor.redact(input)).toBe(input);
  });

  it('matches only whole keys in exact mode', () => {
    const redactor = createRedactor({ keyMatch: 'exact' });

    const result = redactor.redact({
      API_KEY: SECRET,
      userApiKey: SECRET,
    });

    expect(result).toEqual({
      API_KEY: REDACTED,
      userApiKey: SECRET,
    });
  });

  it('keeps a __proto__ key as an own property of the copy', () => {
    const redactor = createRedactor();
    const input = JSON.parse('{"__proto__":{"token":"abc"},"password":"x"}') as JsonValue;

    const result = redactor.redact(input) as Record<string, JsonValue>;

    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);

    expect(Object.getOwnPropertyDescriptor(
      result,
      '__proto__',
    )?.value).toEqual({ token: REDACTED });

    expect(result.password).toBe(REDACTED);
  });
});

describe('createRedactor by path', () => {
  it('redacts a dotted path', () => {
    const redactor = createRedactor({ paths: ['user.email'] });

    const result = redactor.redact({
      user: {
        email: 'someone',
        name: 'ana',
      },
      email: 'kept',
    });

    expect(result).toEqual({
      user: {
        email: REDACTED,
        name: 'ana',
      },
      email: 'kept',
    });
  });

  it('lets * stand for one segment', () => {
    const redactor = createRedactor({
      paths: ['headers.*.value'],
      defaults: false,
    });

    const result = redactor.redact({
      headers: {
        first: { value: 'a' },
        second: {
          value: 'b',
          name: 'kept',
        },
      },
      value: 'kept',
      other: { first: { value: 'kept' } },
    });

    expect(result).toEqual({
      headers: {
        first: { value: REDACTED },
        second: {
          value: REDACTED,
          name: 'kept',
        },
      },
      value: 'kept',
      other: { first: { value: 'kept' } },
    });
  });

  it('treats an array index as a segment', () => {
    const redactor = createRedactor({
      paths: [
        'items.*.code',
        'items.0',
      ],
      defaults: false,
    });

    const result = redactor.redact({
      items: [
        { code: 'a' },
        { code: 'b' },
      ],
    });

    expect(result).toEqual({
      items: [
        REDACTED,
        { code: REDACTED },
      ],
    });
  });

  it('leaves a record without the path unchanged', () => {
    const redactor = createRedactor({ paths: ['user.email'] });
    const input = deepFreeze({ user: 'ana' });

    expect(redactor.redact(input)).toBe(input);
  });

  it.each([
    '',
    'user..email',
    'user.',
  ])('refuses the path "%s"', (path) => {
    expect(() => createRedactor({ paths: [path] })).toThrow(RangeError);
  });
});

describe('createRedactor by value pattern', () => {
  it('redacts a JWT inside a sentence', () => {
    const redactor = createRedactor();

    const result = redactor.redact(`session ${JWT} expired`);

    expect(result).toBe(`session ${REDACTED} expired`);
  });

  it('redacts a bearer token and keeps the scheme', () => {
    const redactor = createRedactor();

    const result = redactor.redact({ header: 'Bearer abc.DEF-123_xyz' });

    expect(result).toEqual({ header: `Bearer ${REDACTED}` });
  });

  it('redacts an e-mail address', () => {
    const redactor = createRedactor();

    const result = redactor.redact(['write to ana.silva+logs@mail.example.com today']);

    expect(result).toEqual([`write to ${REDACTED} today`]);
  });

  it('keeps the word bearer in prose', () => {
    const redactor = createRedactor();

    const result = redactor.redact('the bearer of bad news');

    expect(result).toBe('the bearer of bad news');
  });

  it.each([
    [
      'holds a digit',
      'abc123opaque',
    ],
    [
      'is long',
      'abcdefghijklmnopqrstuv',
    ],
  ])('redacts a token after a lower-case bearer scheme when it %s', (
    _label,
    token,
  ) => {
    const redactor = createRedactor();

    const result = redactor.redact(`retrying with bearer ${token} now`);

    expect(result).toBe(`retrying with bearer ${REDACTED} now`);
  });

  it('redacts an e-mail address with an upper-case domain', () => {
    const redactor = createRedactor();

    const result = redactor.redact('mail ANA@EXAMPLE.COM now');

    expect(result).toBe(`mail ${REDACTED} now`);
  });

  it.each([
    [
      'dotted',
      'a.',
    ],
    [
      'dashed',
      'a-',
    ],
    [
      'JWT-shaped',
      'eyJ-',
    ],
  ])('scans a long %s string without a value pattern in linear time', (
    _label,
    unit,
  ) => {
    const redactor = createRedactor();
    const input = unit.repeat(50_000);
    const startedAt = performance.now();

    const result = redactor.redact(input);

    expect(result).toBe(input);
    expect(performance.now() - startedAt).toBeLessThan(500);
  });

  it('redacts a card number that passes the Luhn check', () => {
    const redactor = createRedactor();

    const result = redactor.redact({
      note: `paid with ${LUHN_VALID_CARD}`,
      compact: '4111111111111111',
      dashed: '5555-5555-5555-4444',
    });

    expect(result).toEqual({
      note: `paid with ${REDACTED}`,
      compact: REDACTED,
      dashed: REDACTED,
    });
  });

  it('keeps a number that fails the Luhn check', () => {
    const redactor = createRedactor();
    const input = deepFreeze({ note: `order ${LUHN_INVALID_CARD}` });

    expect(redactor.redact(input)).toBe(input);
  });

  it('applies added patterns', () => {
    const redactor = createRedactor({
      patterns: [
        /\d{3}-\d{2}-\d{4}/,
        /pin:\d+/gi,
      ],
    });

    const result = redactor.redact('ssn 123-45-6789 and 987-65-4321, PIN:42');

    expect(result).toBe(`ssn ${REDACTED} and ${REDACTED}, ${REDACTED}`);
  });

  it('keeps numbers, booleans and null as they are', () => {
    const redactor = createRedactor();

    const input = deepFreeze([
      1,
      true,
      null,
    ]);

    expect(redactor.redact(input)).toBe(input);
  });
});

describe('createRedactor on URLs', () => {
  it('removes the credentials and censors a sensitive query parameter', () => {
    const redactor = createRedactor();

    const result = redactor.redact('https://ana:hunter2@api.example.com/v1/items?page=2&api_key=abc123&q=x');

    expect(result).toBe(`https://api.example.com/v1/items?page=2&api_key=${REDACTED}&q=x`);
  });

  it('redacts a URL instance through the string toPlain writes for it', () => {
    const redactor = createRedactor();
    const plain = toPlain({ link: new URL('https://ana:hunter2@example.com/callback#access_token=abc&state=1') });

    const result = redactor.redact(plain ?? null);

    expect(result).toEqual({ link: `https://example.com/callback#access_token=${REDACTED}&state=1` });
  });

  it('decodes a parameter name before matching it', () => {
    const redactor = createRedactor();

    const result = redactor.redact('https://example.com/?api%5Fkey=abc&flag&%E0=1');

    expect(result).toBe(`https://example.com/?api%5Fkey=${REDACTED}&flag&%E0=1`);
  });

  it('keeps a URL with nothing to redact', () => {
    const redactor = createRedactor();
    const url = 'https://example.com/path?page=1#top';

    expect(redactor.redact(url)).toBe(url);
  });

  it('keeps a string that only looks like a URL', () => {
    const redactor = createRedactor();
    const value = 'https://[broken';

    expect(redactor.redact(value)).toBe(value);
  });
});

describe('createRedactor censor modes', () => {
  it('keeps the last four characters in partial mode', () => {
    const redactor = createRedactor({ censor: 'partial' });

    const result = redactor.redact({
      token: 'abcdefghijkl',
      card: `card ${LUHN_VALID_CARD}`,
      pin: { password: 'short' },
      cvv: 123,
    });

    expect(result).toEqual({
      token: `${REDACTED}ijkl`,
      card: `card ${REDACTED}4242`,
      pin: { password: REDACTED },
      cvv: REDACTED,
    });
  });
});

describe('createRedactor copies', () => {
  it('leaves a deep-frozen input unmodified', () => {
    const redactor = createRedactor();

    const input = deepFreeze({
      user: {
        password: SECRET,
        tags: ['a'],
      },
    });

    const snapshot = structuredClone(input);

    const result = redactor.redact(input);

    expect(input).toEqual(snapshot);

    expect(result).toEqual({
      user: {
        password: REDACTED,
        tags: ['a'],
      },
    });
  });

  it('returns untouched branches by reference', () => {
    const redactor = createRedactor();
    const untouched = { name: 'ana' };
    const list = [{ id: 1 }];

    const input = deepFreeze({
      untouched,
      list,
      auth: { token: SECRET },
    });

    const result = redactor.redact(input) as Record<string, JsonValue>;

    expect(result).not.toBe(input);
    expect(result.untouched).toBe(untouched);
    expect(result.list).toBe(list);
  });

  it('leaves no default secret at any depth', () => {
    const redactor = createRedactor();

    const input = deepFreeze({
      level1: {
        level2: [
          {
            level3: {
              Authorization: `Bearer ${SECRET}`,
              cookie: SECRET,
              nested: [[{ refresh_token: SECRET }]],
              message: `jwt ${JWT}, mail ana@example.com, card ${LUHN_VALID_CARD}`,
              link: `https://u:${SECRET}@example.com/?token=${SECRET}`,
            },
          },
        ],
      },
    });

    const strings = allStrings(redactor.redact(input)).join('\n');

    for (const secret of [
      SECRET,
      JWT,
      'ana@example.com',
      LUHN_VALID_CARD,
    ]) {
      expect(strings).not.toContain(secret);
    }
  });
});
