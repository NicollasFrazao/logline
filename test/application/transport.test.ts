import { describe, expect, it } from 'vitest';

import { NO_BINDINGS, createLogRecord } from '../../src/domain/log-record.js';
import { MemoryTransport } from '../support/memory-transport.js';
import { describeTransportContract } from '../support/transport-contract.js';

describeTransportContract(
  'MemoryTransport',
  () => new MemoryTransport(),
);

describe('MemoryTransport', () => {
  it('keeps the records it receives, in order, and is flushed and closed', async () => {
    const transport = new MemoryTransport('warn');

    const record = createLogRecord({
      time: '2026-12-16T12:00:00.000Z',
      level: 'warn',
      message: 'kept',
      bindings: NO_BINDINGS,
      fields: {},
    });

    transport.write(record);

    await transport.close();

    expect({
      level: transport.level,
      lines: transport.lines,
      flushCount: transport.flushCount,
      isClosed: transport.isClosed,
    }).toEqual({
      level: 'warn',
      lines: ['{"time":"2026-12-16T12:00:00.000Z","level":"warn","message":"kept"}'],
      flushCount: 1,
      isClosed: true,
    });
  });
});
