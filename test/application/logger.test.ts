import { describe, expect, it, vi } from 'vitest';

import type { ContextSource } from '../../src/application/context-source.js';
import { createLogger } from '../../src/application/logger.js';
import type { LoggerOptions } from '../../src/application/logger.js';
import type { Transport, TransportFailure } from '../../src/application/transport.js';
import { LOG_LEVELS } from '../../src/domain/level.js';
import type { LogLevel } from '../../src/domain/level.js';
import { createRedactor } from '../../src/domain/redaction.js';
import { FixedClock } from '../support/fixed-clock.js';
import { MemoryTransport } from '../support/memory-transport.js';

const TIME = '2026-12-16T12:00:00.000Z';

const SECRET = 's3cr3t-value-123';

function setUp(overrides: Partial<LoggerOptions> = {}) {
  const transport = new MemoryTransport();
  const failures: TransportFailure[] = [];

  const logger = createLogger({
    level: 'trace',
    transports: [transport],
    clock: new FixedClock(TIME),
    reportError: (failure) => {
      failures.push(failure);
    },
    ...overrides,
  });

  return {
    logger,
    transport,
    failures,
  };
}

function parsedLines(transport: MemoryTransport): Record<string, unknown>[] {
  return transport.lines.map((line) => JSON.parse(line) as Record<string, unknown>);
}

function throwingTransport(error: unknown): Transport {
  return {
    level: 'trace',
    write: () => {
      throw error;
    },
  };
}

describe('Logger levels', () => {
  it.each(LOG_LEVELS.map((level) => [level]))('writes a record at %s with its fields', (level) => {
    const {
      logger,
      transport,
    } = setUp();

    logger[level](
      'served',
      { status: 200 },
    );

    expect(parsedLines(transport)).toEqual([
      {
        time: TIME,
        level,
        message: 'served',
        status: 200,
      },
    ]);
  });

  it('builds no record and calls neither the clock nor the context source for a disabled level', () => {
    const clock = new FixedClock(TIME);

    const now = vi.spyOn(
      clock,
      'now',
    );

    const contextSource: ContextSource = { fields: vi.fn(() => ({ requestId: 'r-1' })) };

    const {
      logger,
      transport,
    } = setUp({
      level: 'warn',
      clock,
      contextSource,
    });

    logger.info(
      'dropped',
      { status: 200 },
    );

    logger.error('kept');

    expect({
      records: transport.records.length,
      clockCalls: now.mock.calls.length,
      contextCalls: vi.mocked(contextSource.fields).mock.calls.length,
    }).toEqual({
      records: 1,
      clockCalls: 1,
      contextCalls: 1,
    });
  });

  it('tells which levels are enabled, from the logger and transport thresholds', () => {
    const { logger } = setUp({
      level: 'debug',
      transports: [
        new MemoryTransport('info'),
        new MemoryTransport('error'),
      ],
    });

    const enabled = LOG_LEVELS.filter((level) => logger.isLevelEnabled(level));

    expect(enabled).toEqual<LogLevel[]>([
      'info',
      'warn',
      'error',
      'fatal',
    ]);
  });

  it('enables no level without a transport', () => {
    const { logger } = setUp({ transports: [] });

    const enabled = LOG_LEVELS.filter((level) => logger.isLevelEnabled(level));

    expect(enabled).toEqual([]);
  });

  it('reads the time from the clock for each record', () => {
    const clock = new FixedClock(TIME);

    const {
      logger,
      transport,
    } = setUp({ clock });

    logger.info('first');
    clock.advance(1500);

    logger.info('second');

    expect(transport.records.map((record) => record.time)).toEqual([
      TIME,
      '2026-12-16T12:00:01.500Z',
    ]);
  });
});

describe('Logger per-transport thresholds', () => {
  it('hands each record only to the transports whose threshold it passes', () => {
    const verbose = new MemoryTransport('debug');
    const quiet = new MemoryTransport('error');

    const { logger } = setUp({
      level: 'info',
      transports: [
        verbose,
        quiet,
      ],
    });

    logger.debug('below the logger');
    logger.info('info');
    logger.error('error');

    expect({
      verbose: verbose.records.map((record) => record.message),
      quiet: quiet.records.map((record) => record.message),
    }).toEqual({
      verbose: [
        'info',
        'error',
      ],
      quiet: ['error'],
    });
  });

  it('gives every transport the same frozen record', () => {
    const first = new MemoryTransport();
    const second = new MemoryTransport();

    const { logger } = setUp({
      transports: [
        first,
        second,
      ],
    });

    logger.info('shared');

    expect(first.records[0]).toBe(second.records[0]);
  });

  it('keeps nested fields, bindings and the error from a transport that mutates them', () => {
    const attempts: boolean[] = [];

    const tryTo = (mutate: () => void): void => {
      try {
        mutate();
        attempts.push(false);
      } catch {
        attempts.push(true);
      }
    };

    const mutating: Transport = {
      level: 'trace',
      write: (record) => {
        const fields = record.fields as {
          user: Record<string, unknown>;
          request: Record<string, unknown>;
        };

        const error = record.error as Record<string, unknown> | undefined;

        tryTo(() => {
          fields.user.role = 'admin';
        });

        if (error === undefined) {
          return;
        }

        tryTo(() => {
          fields.request.path = '/changed';
        });

        tryTo(() => {
          error.message = 'changed';
        });
      },
    };

    const second = new MemoryTransport();

    const { logger } = setUp({
      transports: [
        mutating,
        second,
      ],
    });

    const child = logger.child({ user: { role: 'guest' } });

    child.error(
      new Error('original'),
      'failed',
      { request: { path: '/orders' } },
    );

    child.info('later');

    const [
      failed,
      later,
    ] = second.records;

    expect({
      attempts,
      role: failed?.fields.user,
      request: failed?.fields.request,
      error: failed?.error?.message,
      laterRole: later?.fields.user,
      laterLine: JSON.parse(later?.toLine() ?? '{}') as unknown,
    }).toEqual({
      attempts: [
        true,
        true,
        true,
        true,
      ],
      role: { role: 'guest' },
      request: { path: '/orders' },
      error: 'original',
      laterRole: { role: 'guest' },
      laterLine: expect.objectContaining({ user: { role: 'guest' } }) as unknown,
    });
  });
});

describe('Logger.error and Logger.fatal', () => {
  it('writes error(err, msg, fields) with the serialized error last', () => {
    const {
      logger,
      transport,
    } = setUp();

    const failure = new TypeError('bad input');

    logger.error(
      failure,
      'request failed',
      { status: 500 },
    );

    expect(parsedLines(transport)).toEqual([
      {
        time: TIME,
        level: 'error',
        message: 'request failed',
        status: 500,
        error: {
          name: 'TypeError',
          message: 'bad input',
          stack: failure.stack,
        },
      },
    ]);
  });

  it('takes the error message when no message is given', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.fatal(new Error('disk full'));

    expect(transport.records[0]?.message).toBe('disk full');
  });

  it('takes the text of a thrown value that is not an error as the message', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.error({ code: 42 });

    expect(transport.records[0]).toMatchObject({
      message: '[object Object]',
      error: {
        name: 'NonError',
        message: '[object Object]',
      },
    });
  });

  it('treats a string first argument as the message, with fields', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.fatal(
      'shutting down',
      { signal: 'SIGTERM' },
    );

    expect(parsedLines(transport)).toEqual([
      {
        time: TIME,
        level: 'fatal',
        message: 'shutting down',
        signal: 'SIGTERM',
      },
    ]);
  });

  it('logs a thrown string followed by a message as an error, keeping the message and fields', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.error(
      'boom',
      'request failed',
      { id: 1 },
    );

    expect(parsedLines(transport)).toEqual([
      {
        time: TIME,
        level: 'error',
        message: 'request failed',
        id: 1,
        error: {
          name: 'NonError',
          message: 'boom',
        },
      },
    ]);
  });

  it('logs a thrown undefined as an error', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.error(
      undefined,
      'odd throw',
    );

    expect(transport.records[0]?.error).toEqual({
      name: 'NonError',
      message: 'undefined',
    });
  });

  it('skips a disabled error or fatal call', () => {
    const {
      logger,
      transport,
    } = setUp({ transports: [new MemoryTransport('fatal')] });

    logger.error(new Error('ignored'));

    expect(transport.records).toEqual([]);
  });
});

describe('Logger.child', () => {
  it('adds its bindings to every record', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.child({ service: 'api' }).info(
      'served',
      { status: 200 },
    );

    expect(parsedLines(transport)).toEqual([
      {
        time: TIME,
        level: 'info',
        message: 'served',
        service: 'api',
        status: 200,
      },
    ]);
  });

  it('adds the bindings of a child of a child on top of its parent', () => {
    const {
      logger,
      transport,
    } = setUp();

    const child = logger.child({
      service: 'api',
      user: 'parent',
    });

    child.child({
      user: 'grandchild',
      requestId: 'r-1',
    }).info('served');

    child.info('parent');

    expect(transport.records.map((record) => record.fields)).toEqual([
      {
        service: 'api',
        user: 'grandchild',
        requestId: 'r-1',
      },
      {
        service: 'api',
        user: 'parent',
      },
    ]);
  });

  it('lets a call field override a binding', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.child({
      user: 'bound',
      service: 'api',
    }).info(
      'served',
      { user: 'call' },
    );

    expect(parsedLines(transport)[0]).toEqual({
      time: TIME,
      level: 'info',
      message: 'served',
      user: 'call',
      service: 'api',
    });
  });

  it('lets a binding override the request context, and the context fill the rest', () => {
    const {
      logger,
      transport,
    } = setUp({
      contextSource: {
        fields: () => ({
          user: 'context',
          requestId: 'r-1',
        }),
      },
    });

    logger.child({ user: 'bound' }).info('served');

    expect(parsedLines(transport)[0]).toEqual({
      time: TIME,
      level: 'info',
      message: 'served',
      user: 'bound',
      requestId: 'r-1',
    });
  });

  it('shares the transports, threshold and failure count of its parent', async () => {
    const transport = new MemoryTransport('warn');

    const { logger } = setUp({
      transports: [
        transport,
        throwingTransport(new Error('down')),
      ],
    });

    const child = logger.child({ service: 'api' });

    child.warn('written');
    await child.flush();

    expect({
      isInfoEnabled: child.isLevelEnabled('info'),
      records: transport.records.length,
      flushCount: transport.flushCount,
      failureCount: logger.failureCount,
    }).toEqual({
      isInfoEnabled: true,
      records: 1,
      flushCount: 1,
      failureCount: 1,
    });
  });
});

describe('Logger context source', () => {
  it('adds the ambient fields, under the call fields', () => {
    const {
      logger,
      transport,
    } = setUp({
      contextSource: {
        fields: () => ({
          requestId: 'r-1',
          route: '/context',
        }),
      },
    });

    logger.info(
      'served',
      { route: '/call' },
    );

    expect(transport.records[0]?.fields).toEqual({
      requestId: 'r-1',
      route: '/call',
    });
  });

  it('adds nothing outside a context', () => {
    const {
      logger,
      transport,
    } = setUp({ contextSource: { fields: () => undefined } });

    logger.info('served');

    expect(transport.records[0]?.fields).toEqual({});
  });
});

describe('Logger fields', () => {
  it('makes unsafe fields JSON-safe without throwing', () => {
    const {
      logger,
      transport,
    } = setUp();

    const cyclic: Record<string, unknown> = { name: 'loop' };
    cyclic.self = cyclic;

    logger.info(
      'served',
      {
        cyclic,
        count: 10n,
      },
    );

    expect(transport.records[0]?.fields).toEqual({
      cyclic: {
        name: 'loop',
        self: '[Circular]',
      },
      count: '10',
    });
  });

  it('ignores fields that do not serialize to an object', () => {
    const {
      logger,
      transport,
    } = setUp();

    const unreadable = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new Error('no keys');
        },
      },
    );

    logger.info(
      'served',
      unreadable,
    );

    expect(transport.records[0]?.fields).toEqual({});
  });
});

describe('Logger transport failures', () => {
  it('still writes to a working transport next to a throwing one, and reports once', () => {
    const failure = new Error('disk full');
    const broken = throwingTransport(failure);
    const working = new MemoryTransport();

    const {
      logger,
      failures,
    } = setUp({
      transports: [
        broken,
        working,
      ],
    });

    logger.info('first');
    logger.info('second');

    expect({
      written: working.records.map((record) => record.message),
      failures,
      failureCount: logger.failureCount,
    }).toEqual({
      written: [
        'first',
        'second',
      ],
      failures: [
        {
          transport: broken,
          operation: 'write',
          error: failure,
        },
      ],
      failureCount: 2,
    });
  });

  it('reports the first failure of each transport', () => {
    const first = throwingTransport(new Error('first'));
    const second = throwingTransport(new Error('second'));

    const {
      logger,
      failures,
    } = setUp({
      transports: [
        first,
        second,
      ],
    });

    logger.info('one');
    logger.info('two');

    expect(failures.map((failure) => failure.transport)).toEqual([
      first,
      second,
    ]);
  });

  it('contains a reporter that throws', () => {
    const { logger } = setUp({
      transports: [throwingTransport(new Error('down'))],
      reportError: () => {
        throw new Error('reporter down');
      },
    });

    expect(() => {
      logger.info('served');
    }).not.toThrow();
  });
});

describe('Logger flush and close', () => {
  function slowTransport(onDone: (operation: string) => void): Transport {
    return {
      level: 'trace',
      write: () => undefined,
      flush: async () => {
        await new Promise((resolve) => {
          setTimeout(
            resolve,
            5,
          );
        });

        onDone('flush');
      },
      close: async () => {
        await new Promise((resolve) => {
          setTimeout(
            resolve,
            5,
          );
        });

        onDone('close');
      },
    };
  }

  it('awaits the flush of every transport', async () => {
    const done: string[] = [];
    const memory = new MemoryTransport();

    const { logger } = setUp({
      transports: [
        slowTransport((operation) => done.push(`a:${operation}`)),
        memory,
        slowTransport((operation) => done.push(`b:${operation}`)),
        {
          level: 'trace',
          write: () => undefined,
        },
      ],
    });

    await logger.flush();

    expect({
      done: done.toSorted((
        left,
        right,
      ) => left.localeCompare(right)),
      flushCount: memory.flushCount,
    }).toEqual({
      done: [
        'a:flush',
        'b:flush',
      ],
      flushCount: 1,
    });
  });

  it('awaits the close of every transport', async () => {
    const done: string[] = [];
    const memory = new MemoryTransport();

    const { logger } = setUp({
      transports: [
        slowTransport((operation) => done.push(operation)),
        memory,
      ],
    });

    await logger.close();

    expect({
      done,
      isClosed: memory.isClosed,
    }).toEqual({
      done: ['close'],
      isClosed: true,
    });
  });

  it('reports a transport whose close rejects, and still closes the others', async () => {
    const reason = new Error('cannot close');

    const failing: Transport = {
      level: 'trace',
      write: () => undefined,
      close: () => Promise.reject(reason),
    };

    const memory = new MemoryTransport();

    const {
      logger,
      failures,
    } = setUp({
      transports: [
        failing,
        memory,
      ],
    });

    await logger.close();

    expect({
      failures,
      isClosed: memory.isClosed,
    }).toEqual({
      failures: [
        {
          transport: failing,
          operation: 'close',
          error: reason,
        },
      ],
      isClosed: true,
    });
  });
});

describe('Logger redaction', () => {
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

  it('lets no default secret reach a transport, at any depth, in fields, bindings, context or error', () => {
    const contextSource: ContextSource = {
      fields: () => ({
        headers: { authorization: `Bearer ${SECRET}` },
        session: { deep: { deeper: { cookie: SECRET } } },
      }),
    };

    const {
      logger,
      transport,
    } = setUp({ contextSource });

    const failure = Object.assign(
      new Error(`login failed for admin@example.com with Bearer ${SECRET}`),
      {
        password: SECRET,
        cause: Object.assign(
          new Error('upstream'),
          { config: { apiKey: SECRET } },
        ),
      },
    );

    logger.child({
      db: { credentials: { password: SECRET } },
      items: [{ token: SECRET }],
    }).error(
      failure,
      'request failed',
      {
        user: { profile: { secret: SECRET } },
        list: [[{ 'X-Api-Key': SECRET }]],
        url: `https://user:${SECRET}@example.com/?access_token=${SECRET}`,
      },
    );

    const [record] = transport.records;

    expect({
      inLine: transport.lines.join('').includes(SECRET),
      inRecord: allStrings(record).some((text) => text.includes(SECRET)),
      inEmail: transport.lines.join('').includes('admin@example.com'),
    }).toEqual({
      inLine: false,
      inRecord: false,
      inEmail: false,
    });
  });

  it('applies a redaction path to the error under the key error', () => {
    const {
      logger,
      transport,
    } = setUp({ redactor: createRedactor({ paths: ['error.code'] }) });

    logger.error(Object.assign(
      new Error('refused'),
      { code: 'E_PRIVATE' },
    ));

    expect(transport.records[0]?.error?.code).toBe('[REDACTED]');
  });

  it('redacts the bindings once, when the child is created', () => {
    const redactor = createRedactor();

    const redact = vi.spyOn(
      redactor,
      'redact',
    );

    const { logger } = setUp({ redactor });
    const child = logger.child({ service: 'api' });
    redact.mockClear();

    child.info('first');
    child.info('second');

    expect(redact).not.toHaveBeenCalled();
  });
});
