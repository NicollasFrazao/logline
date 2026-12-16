import type { LogLevel } from '../domain/level.js';
import type { LogRecord } from '../domain/log-record.js';

/**
 * Port through which a logger hands its records to a destination: the console, a file, a worker
 * thread, a batching transport.
 *
 * @remarks
 * A record reaches a transport already redacted. The same frozen record goes to every transport of
 * the logger, so its line is serialized once.
 *
 * @example
 * ```ts
 * import { createLogger, type LogRecord, type Transport } from '@nicollasfrazao/logline';
 *
 * const lines: string[] = [];
 *
 * const memory: Transport = {
 *   level: 'warn',
 *   write: (record: LogRecord) => {
 *     lines.push(record.toLine());
 *   },
 * };
 *
 * createLogger({ transports: [memory] }).warn('disk almost full');
 * ```
 */
export interface Transport {
  /**
   * The least severe level this transport accepts; a record below it is not handed to it, even when
   * the logger's threshold lets it through. Read once, when the logger is created.
   */
  readonly level: LogLevel;

  /**
   * Takes one record, synchronously.
   *
   * @remarks
   * Must not throw: a write that fails is the transport's to contain. A transport that throws
   * anyway is caught by the logger, which counts the failure, reports the first one and still hands
   * the record to the other transports.
   *
   * @param record - The redacted record to write.
   */
  readonly write: (record: LogRecord) => void;

  /**
   * Delivers everything the transport still holds.
   *
   * @returns A promise settled once the held records are written or given up on.
   */
  readonly flush?: () => Promise<void>;

  /**
   * Flushes and releases what the transport holds open (a stream, a file, a worker).
   *
   * @returns A promise settled once the transport is closed.
   */
  readonly close?: () => Promise<void>;
}

/**
 * What a logger reports when one of its transports fails: which transport, what it threw, and
 * during which operation.
 */
export interface TransportFailure {
  /** The transport that failed. */
  readonly transport: Transport;

  /** The operation that failed. */
  readonly operation: 'write' | 'flush' | 'close';

  /** The value the transport threw, or the reason its promise rejected with. */
  readonly error: unknown;
}

/**
 * Callback a logger gives the first failure of each transport to, so it is seen once rather than on
 * every record.
 */
export type ErrorReporter = (failure: TransportFailure) => void;
