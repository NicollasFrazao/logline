import { describe, expect, it, vi } from 'vitest';

import { LOG_LEVELS } from '../../src/domain/level.js';
import type { LogLevel } from '../../src/domain/level.js';
import { NO_BINDINGS, createLogRecord, serializeBindings } from '../../src/domain/log-record.js';
import type { JsonObject, LogRecord } from '../../src/domain/log-record.js';
import { ConsoleTransport } from '../../src/index.js';
import type { ConsoleTransportOptions } from '../../src/index.js';
import { MemoryStream } from '../support/memory-stream.js';
import { describeTransportContract } from '../support/transport-contract.js';

const TIME = '2026-12-16T12:00:00.000Z';

function makeRecord(
  level: LogLevel,
  fields: JsonObject = {},
  error?: JsonObject,
): LogRecord {
  return createLogRecord({
    time: TIME,
    level,
    message: 'served',
    bindings: NO_BINDINGS,
    fields,
    error,
  });
}

function setUp(options: ConsoleTransportOptions = {}) {
  const stdout = new MemoryStream();
  const stderr = new MemoryStream();

  const transport = new ConsoleTransport({
    stdout,
    stderr,
    ...options,
  });

  return {
    transport,
    stdout,
    stderr,
  };
}

describeTransportContract(
  'ConsoleTransport',
  () => setUp().transport,
);

describe('ConsoleTransport JSON format', () => {
  it('writes one JSON line per record, the record\'s own line', () => {
    const {
      transport,
      stdout,
    } = setUp();

    const first = makeRecord(
      'info',
      { status: 200 },
    );

    const second = makeRecord('debug');

    transport.write(first);
    transport.write(second);

    expect(stdout.text).toBe(`${first.toLine()}\n${second.toLine()}\n`);
  });

  it('makes a single write call per record, holding the whole line', () => {
    const {
      transport,
      stdout,
      stderr,
    } = setUp();

    transport.write(makeRecord(
      'info',
      {
        user: { id: 'u-1' },
        tags: [
          'a',
          'b',
        ],
      },
    ));

    transport.write(makeRecord(
      'error',
      {},
      {
        name: 'Error',
        message: 'down',
      },
    ));

    expect({
      stdoutCalls: stdout.writeCalls,
      stderrCalls: stderr.writeCalls,
      stdoutChunks: stdout.chunks.length,
      stderrChunks: stderr.chunks.length,
    }).toEqual({
      stdoutCalls: 1,
      stderrCalls: 1,
      stdoutChunks: 1,
      stderrChunks: 1,
    });
  });
});

describe('ConsoleTransport streams', () => {
  it.each(LOG_LEVELS.map((level) => [
    level,
    level === 'error' || level === 'fatal' ? 'stderr' : 'stdout',
  ]))('writes a record at %s to %s', (
    level,
    expected,
  ) => {
    const {
      transport,
      stdout,
      stderr,
    } = setUp();

    transport.write(makeRecord(level));

    expect({
      stdout: stdout.lines.length,
      stderr: stderr.lines.length,
    }).toEqual(expected === 'stderr'
      ? {
          stdout: 0,
          stderr: 1,
        }
      : {
          stdout: 1,
          stderr: 0,
        });
  });

  it('writes to process.stdout and process.stderr by default', () => {
    const stdout = vi.spyOn(
      process.stdout,
      'write',
    ).mockReturnValue(true);

    const stderr = vi.spyOn(
      process.stderr,
      'write',
    ).mockReturnValue(true);

    const transport = new ConsoleTransport();
    const info = makeRecord('info');
    const fatal = makeRecord('fatal');

    transport.write(info);
    transport.write(fatal);

    const calls = {
      stdout: stdout.mock.calls,
      stderr: stderr.mock.calls,
    };

    stdout.mockRestore();
    stderr.mockRestore();

    expect(calls).toEqual({
      stdout: [[`${info.toLine()}\n`]],
      stderr: [[`${fatal.toLine()}\n`]],
    });
  });
});

describe('ConsoleTransport threshold', () => {
  it('takes every level by default', () => {
    const { transport } = setUp();

    expect(transport.level).toBe('trace');
  });

  it('neither formats nor writes a record below its level', () => {
    const {
      transport,
      stdout,
    } = setUp({
      level: 'warn',
      format: 'pretty',
    });

    const record = makeRecord('info');

    const toLine = vi.fn(record.toLine);

    const spied: LogRecord = {
      ...record,
      get fields(): JsonObject {
        throw new Error('formatted');
      },
      toLine,
    };

    transport.write(spied);

    expect({
      writeCalls: stdout.writeCalls,
      toLineCalls: toLine.mock.calls.length,
    }).toEqual({
      writeCalls: 0,
      toLineCalls: 0,
    });
  });
});

describe('ConsoleTransport pretty format', () => {
  it('writes the time, the level, the message, then the fields', () => {
    const {
      transport,
      stdout,
    } = setUp({ format: 'pretty' });

    transport.write(makeRecord(
      'info',
      {
        status: 200,
        user: { id: 'u-1' },
      },
    ));

    expect(stdout.text).toBe(`${TIME} INFO  served {"status":200,"user":{"id":"u-1"}}\n`);
  });

  it('writes only the time, the level and the message when there are no fields', () => {
    const {
      transport,
      stdout,
    } = setUp({ format: 'pretty' });

    transport.write(makeRecord('debug'));

    expect(stdout.text).toBe(`${TIME} DEBUG served\n`);
  });

  it('writes the error after the fields, on the error stream', () => {
    const {
      transport,
      stderr,
    } = setUp({ format: 'pretty' });

    transport.write(makeRecord(
      'error',
      { orderId: 'o-1' },
      {
        name: 'Error',
        message: 'down',
      },
    ));

    expect(stderr.text).toBe(`${TIME} ERROR served {"orderId":"o-1","error":{"name":"Error","message":"down"}}\n`);
  });

  it('leaves out a field with a reserved key, as the JSON line does', () => {
    const {
      transport,
      stdout,
    } = setUp({ format: 'pretty' });

    const record = createLogRecord({
      time: TIME,
      level: 'warn',
      message: 'served',
      bindings: serializeBindings(
        NO_BINDINGS,
        {
          level: 'bound',
          service: 'api',
        },
      ),
      fields: { message: 'shadow' },
    });

    transport.write(record);

    expect(stdout.text).toBe(`${TIME} WARN  served {"service":"api"}\n`);
  });

  it('keeps a field named __proto__ as a field', () => {
    const {
      transport,
      stdout,
    } = setUp({ format: 'pretty' });

    const fields = JSON.parse('{"__proto__":{"polluted":true}}') as JsonObject;

    transport.write(makeRecord(
      'info',
      fields,
    ));

    expect(stdout.text).toBe(`${TIME} INFO  served {"__proto__":{"polluted":true}}\n`);
  });
});
