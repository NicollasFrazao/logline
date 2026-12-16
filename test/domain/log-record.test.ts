import { describe, expect, it } from 'vitest';

import { NO_BINDINGS, RESERVED_KEYS, createLogRecord, isJsonObject, serializeBindings } from '../../src/domain/log-record.js';
import type { LogRecordParts } from '../../src/domain/log-record.js';

const TIME = '2026-12-16T12:00:00.000Z';

function parts(overrides: Partial<LogRecordParts> = {}): LogRecordParts {
  return {
    time: TIME,
    level: 'info',
    message: 'served',
    bindings: NO_BINDINGS,
    fields: {},
    ...overrides,
  };
}

describe('createLogRecord', () => {
  it('writes time, level and message first, then the fields, then the error', () => {
    const record = createLogRecord(parts({
      bindings: serializeBindings(
        NO_BINDINGS,
        { service: 'api' },
      ),
      fields: { status: 200 },
      error: {
        name: 'Error',
        message: 'boom',
      },
    }));

    const line = record.toLine();

    expect(line).toBe('{"time":"2026-12-16T12:00:00.000Z","level":"info","message":"served","service":"api","status":200,"error":{"name":"Error","message":"boom"}}');
  });

  it('lets the reserved keys win over fields with the same name', () => {
    const record = createLogRecord(parts({
      bindings: serializeBindings(
        NO_BINDINGS,
        { level: 'forged' },
      ),
      fields: {
        time: 'forged',
        message: 'forged',
        error: 'forged',
        kept: true,
      },
    }));

    const parsed = JSON.parse(record.toLine()) as Record<string, unknown>;

    expect(parsed).toEqual({
      time: TIME,
      level: 'info',
      message: 'served',
      kept: true,
    });
  });

  it('serializes the merged fields whole when a call field has the key of a binding', () => {
    const record = createLogRecord(parts({
      bindings: serializeBindings(
        NO_BINDINGS,
        {
          user: 'parent',
          service: 'api',
        },
      ),
      fields: {
        user: 'call',
        status: 200,
      },
    }));

    const line = record.toLine();

    expect(line).toBe('{"time":"2026-12-16T12:00:00.000Z","level":"info","message":"served","user":"call","service":"api","status":200}');
  });

  it('computes the line once and gives the same string to every caller', () => {
    const record = createLogRecord(parts({ fields: { status: 200 } }));

    const first = record.toLine();

    expect(record.toLine()).toBe(first);
  });

  it('exposes frozen, merged fields and leaves out an absent error', () => {
    const record = createLogRecord(parts({
      bindings: serializeBindings(
        NO_BINDINGS,
        { service: 'api' },
      ),
      fields: { status: 200 },
    }));

    expect({
      fields: record.fields,
      hasError: 'error' in record,
      isFrozen: Object.isFrozen(record) && Object.isFrozen(record.fields),
    }).toEqual({
      fields: {
        service: 'api',
        status: 200,
      },
      hasError: false,
      isFrozen: true,
    });
  });

  it('keeps a __proto__ field as an own key of the line', () => {
    const fields = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, never>;

    const record = createLogRecord(parts({ fields }));

    expect({
      line: record.toLine(),
      polluted: ({} as Record<string, unknown>).polluted,
    }).toEqual({
      line: '{"time":"2026-12-16T12:00:00.000Z","level":"info","message":"served","__proto__":{"polluted":true}}',
      polluted: undefined,
    });
  });
});

describe('serializeBindings', () => {
  it('adds a child binding on top of its parent, the child winning on the same key', () => {
    const parent = serializeBindings(
      NO_BINDINGS,
      {
        service: 'api',
        user: 'parent',
      },
    );

    const child = serializeBindings(
      parent,
      {
        user: 'child',
        requestId: 'r-1',
      },
    );

    expect(child).toEqual({
      fields: {
        service: 'api',
        user: 'child',
        requestId: 'r-1',
      },
      fragment: '"service":"api","user":"child","requestId":"r-1"',
    });
  });

  it('leaves the reserved keys out of the fragment', () => {
    const bindings = serializeBindings(
      NO_BINDINGS,
      Object.fromEntries([...RESERVED_KEYS].map((key) => [
        key,
        'forged',
      ])),
    );

    expect(bindings.fragment).toBe('');
  });

  it('reuses the parent when the child adds nothing', () => {
    const parent = serializeBindings(
      NO_BINDINGS,
      { service: 'api' },
    );

    const child = serializeBindings(
      parent,
      {},
    );

    expect(child.fields).toBe(parent.fields);
  });
});

describe('isJsonObject', () => {
  it.each([
    [
      {},
      true,
    ],
    [
      [],
      false,
    ],
    [
      null,
      false,
    ],
    [
      'text',
      false,
    ],
    [
      undefined,
      false,
    ],
  ] as const)('tells whether %j is a plain object', (
    value,
    expected,
  ) => {
    expect(isJsonObject(value)).toBe(expected);
  });
});
