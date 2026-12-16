import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConsoleTransport, LOG_LEVELS, createLogger } from '../src/index.js';
import type { LoggerOptions, LogLevel, Transport } from '../src/index.js';
import { MemoryStream } from './support/memory-stream.js';
import { MemoryTransport } from './support/memory-transport.js';

const SECRET = 's3cr3t-value-123';

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function setUp(options: LoggerOptions = {}) {
  const transport = new MemoryTransport();

  const logger = createLogger({
    transports: [transport],
    ...options,
  });

  return {
    logger,
    transport,
  };
}

function enabledLevels(options: LoggerOptions = {}): LogLevel[] {
  const { logger } = setUp(options);

  return LOG_LEVELS.filter((level) => logger.isLevelEnabled(level));
}

beforeEach(() => {
  vi.stubEnv(
    'LOG_LEVEL',
    undefined,
  );

  vi.stubEnv(
    'LOG_SERVICE',
    undefined,
  );

  vi.stubEnv(
    'NODE_ENV',
    undefined,
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('createLogger defaults', () => {
  it('writes at info and above, with no base fields', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.debug('hidden');
    logger.info('shown');

    const [record] = transport.records;

    expect({
      levels: enabledLevels(),
      messages: transport.records.map((written) => written.message),
      fields: record?.fields,
      hasIsoTime: ISO_TIME.test(record?.time ?? ''),
    }).toEqual({
      levels: [
        'info',
        'warn',
        'error',
        'fatal',
      ],
      messages: ['shown'],
      fields: {},
      hasIsoTime: true,
    });
  });

  it('reads the time from the system clock', () => {
    vi.useFakeTimers({ now: new Date('2026-12-16T09:30:00.000Z') });

    const {
      logger,
      transport,
    } = setUp();

    logger.info('now');
    vi.useRealTimers();

    expect(transport.records[0]?.time).toBe('2026-12-16T09:30:00.000Z');
  });

  it('writes JSON lines to process.stdout and errors to process.stderr when no transport is given', () => {
    const stdout = vi.spyOn(
      process.stdout,
      'write',
    ).mockReturnValue(true);

    const stderr = vi.spyOn(
      process.stderr,
      'write',
    ).mockReturnValue(true);

    const logger = createLogger();

    logger.info('served');
    logger.error('failed');

    const lines = [
      ...stdout.mock.calls,
      ...stderr.mock.calls,
    ].map(([chunk]) => JSON.parse(String(chunk)) as Record<string, unknown>);

    expect(lines.map((line) => line.message)).toEqual([
      'served',
      'failed',
    ]);
  });

  it('adds no request context', () => {
    const {
      logger,
      transport,
    } = setUp();

    logger.info('served');

    expect(transport.records[0]?.fields).toEqual({});
  });
});

describe('createLogger level', () => {
  it('takes the level option over LOG_LEVEL', () => {
    vi.stubEnv(
      'LOG_LEVEL',
      'error',
    );

    expect(enabledLevels({ level: 'debug' })).toEqual([
      'debug',
      'info',
      'warn',
      'error',
      'fatal',
    ]);
  });

  it('reads LOG_LEVEL when no level is given', () => {
    vi.stubEnv(
      'LOG_LEVEL',
      'warn',
    );

    expect(enabledLevels()).toEqual([
      'warn',
      'error',
      'fatal',
    ]);
  });

  it('reads LOG_LEVEL in any case', () => {
    vi.stubEnv(
      'LOG_LEVEL',
      'TRACE',
    );

    expect(enabledLevels()).toEqual(LOG_LEVELS);
  });

  it.each([
    ['verbose'],
    [''],
    ['30'],
  ])('falls back to info on an invalid LOG_LEVEL %j', (value) => {
    vi.stubEnv(
      'LOG_LEVEL',
      value,
    );

    expect(enabledLevels()[0]).toBe('info');
  });

  it('refuses a level option that is not a level', () => {
    expect(() => createLogger({ level: 'loud' as LogLevel })).toThrow(new RangeError('Invalid log level "loud".'));
  });
});

describe('createLogger base fields', () => {
  it('reads service and environment from LOG_SERVICE and NODE_ENV', () => {
    vi.stubEnv(
      'LOG_SERVICE',
      'orders-api',
    );

    vi.stubEnv(
      'NODE_ENV',
      'production',
    );

    const {
      logger,
      transport,
    } = setUp();

    logger.info('served');

    expect(JSON.parse(transport.lines[0] ?? '{}')).toEqual({
      time: transport.records[0]?.time,
      level: 'info',
      message: 'served',
      service: 'orders-api',
      environment: 'production',
    });
  });

  it('takes the service and environment options over the environment', () => {
    vi.stubEnv(
      'LOG_SERVICE',
      'from-env',
    );

    vi.stubEnv(
      'NODE_ENV',
      'test',
    );

    const {
      logger,
      transport,
    } = setUp({
      service: 'billing',
      environment: 'staging',
    });

    logger.info('served');

    expect(transport.records[0]?.fields).toEqual({
      service: 'billing',
      environment: 'staging',
    });
  });

  it('takes an empty variable as absent', () => {
    vi.stubEnv(
      'LOG_SERVICE',
      '',
    );

    vi.stubEnv(
      'NODE_ENV',
      '',
    );

    const {
      logger,
      transport,
    } = setUp();

    logger.info('served');

    expect(transport.records[0]?.fields).toEqual({});
  });

  it('adds the bindings after the base fields, and lets a binding override one', () => {
    const {
      logger,
      transport,
    } = setUp({
      service: 'billing',
      environment: 'staging',
      bindings: {
        environment: 'canary',
        region: 'eu-west-1',
      },
    });

    logger.child({ requestId: 'r-1' }).info('served');

    expect(transport.records[0]?.fields).toEqual({
      service: 'billing',
      environment: 'canary',
      region: 'eu-west-1',
      requestId: 'r-1',
    });
  });
});

describe('createLogger redaction', () => {
  it('applies the default rules, plus the added ones', () => {
    const {
      logger,
      transport,
    } = setUp({ redact: { paths: ['user.email'] } });

    logger.info(
      'login',
      {
        password: SECRET,
        user: {
          email: 'plain-text',
          name: 'Ada',
        },
      },
    );

    expect(transport.records[0]?.fields).toEqual({
      password: '[REDACTED]',
      user: {
        email: '[REDACTED]',
        name: 'Ada',
      },
    });
  });

  it('writes every value as it is with redact: false', () => {
    const {
      logger,
      transport,
    } = setUp({ redact: false });

    logger.info(
      'login',
      {
        password: SECRET,
        url: `https://user:${SECRET}@example.com/`,
      },
    );

    expect(transport.records[0]?.fields).toEqual({
      password: SECRET,
      url: `https://user:${SECRET}@example.com/`,
    });
  });

  it('lets no default secret reach the console stream', () => {
    const stdout = new MemoryStream();
    const stderr = new MemoryStream();

    const logger = createLogger({
      level: 'trace',
      transports: [
        new ConsoleTransport({
          stdout,
          stderr,
        }),
        new ConsoleTransport({
          format: 'pretty',
          stdout,
          stderr,
        }),
      ],
      bindings: { db: { credentials: { password: SECRET } } },
    });

    logger.child({ headers: { authorization: `Bearer ${SECRET}` } }).info(
      'request',
      {
        token: SECRET,
        cookie: `session=${SECRET}`,
        nested: { deep: [{ apiKey: SECRET }] },
        url: `https://user:${SECRET}@example.com/?access_token=${SECRET}`,
        contact: 'admin@example.com',
      },
    );

    logger.error(
      Object.assign(
        new Error(`refused for Bearer ${SECRET}`),
        { secret: SECRET },
      ),
      'failed',
    );

    const written = `${stdout.text}${stderr.text}`;

    expect({
      lines: stdout.lines.length + stderr.lines.length,
      hasSecret: written.includes(SECRET),
      hasEmail: written.includes('admin@example.com'),
    }).toEqual({
      lines: 4,
      hasSecret: false,
      hasEmail: false,
    });
  });
});

describe('createLogger transport failures', () => {
  it('writes the first failure of a transport to process.stderr and keeps logging', () => {
    const stderr = vi.spyOn(
      process.stderr,
      'write',
    ).mockReturnValue(true);

    const broken: Transport = {
      level: 'trace',
      write: () => {
        throw new Error('disk full');
      },
    };

    const working = new MemoryTransport();

    const logger = createLogger({
      transports: [
        broken,
        working,
      ],
    });

    logger.info('first');
    logger.info('second');

    expect({
      reports: stderr.mock.calls,
      written: working.records.length,
      failureCount: logger.failureCount,
    }).toEqual({
      reports: [['logline: a transport failed to write: Error: disk full\n']],
      written: 2,
      failureCount: 2,
    });
  });
});
