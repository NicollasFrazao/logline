import type { Transport } from '../../src/application/transport.js';
import type { LogLevel } from '../../src/domain/level.js';
import type { LogRecord } from '../../src/domain/log-record.js';

/** Transport that keeps every record it receives, for tests to read back. */
export class MemoryTransport implements Transport {
  readonly level: LogLevel;

  readonly records: LogRecord[] = [];

  flushCount = 0;

  isClosed = false;

  /** Creates the transport with its threshold; `trace` takes every record. */
  constructor(level: LogLevel = 'trace') {
    this.level = level;
  }

  /** The lines of the records received, in order. */
  get lines(): string[] {
    return this.records.map((record) => record.toLine());
  }

  /** Keeps the record. */
  readonly write = (record: LogRecord): void => {
    this.records.push(record);
  };

  /** Counts the flush. */
  readonly flush = async (): Promise<void> => {
    await Promise.resolve();
    this.flushCount += 1;
  };

  /** Flushes, then marks the transport closed. */
  readonly close = async (): Promise<void> => {
    await this.flush();
    this.isClosed = true;
  };
}
