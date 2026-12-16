import type { Transport } from '../application/transport.js';
import { isEnabled } from '../domain/level.js';
import type { LogLevel } from '../domain/level.js';
import { RESERVED_KEYS } from '../domain/log-record.js';
import type { LogRecord } from '../domain/log-record.js';
import { setOwnProperty } from '../domain/own-property.js';
import type { JsonValue } from '../domain/safe-json.js';

/**
 * Destination a {@link ConsoleTransport} writes its lines to, such as `process.stdout` or any
 * writable stream.
 *
 * @example
 * ```ts
 * import type { ConsoleStream } from '@nicollasfrazao/logline';
 *
 * const lines: string[] = [];
 * const stream: ConsoleStream = { write: (line) => lines.push(line) };
 * ```
 */
export interface ConsoleStream {
  /**
   * Takes one complete line, line break included.
   *
   * @param line - The text of one record, ending with `\n`.
   */
  readonly write: (line: string) => unknown;
}

/**
 * How a {@link ConsoleTransport} writes a record: `json` writes the record's JSON line; `pretty`
 * writes the time, the level, the message, then the fields as JSON, for a person reading a terminal.
 *
 * @example
 * ```ts
 * import type { ConsoleFormat } from '@nicollasfrazao/logline';
 *
 * const format: ConsoleFormat = process.stdout.isTTY ? 'pretty' : 'json';
 * ```
 */
export type ConsoleFormat = 'json' | 'pretty';

/**
 * Settings of a {@link ConsoleTransport}; every one is optional.
 *
 * @example
 * ```ts
 * import { ConsoleTransport, type ConsoleTransportOptions } from '@nicollasfrazao/logline';
 *
 * const options: ConsoleTransportOptions = {
 *   level: 'debug',
 *   format: 'pretty',
 * };
 *
 * const transport = new ConsoleTransport(options);
 * ```
 */
export interface ConsoleTransportOptions {
  /** The least severe level the transport writes; `trace` by default, so the logger decides. */
  readonly level?: LogLevel;

  /** How each record is written; `json` by default. */
  readonly format?: ConsoleFormat;

  /** Where records below `error` go; `process.stdout` by default. */
  readonly stdout?: ConsoleStream;

  /** Where `error` and `fatal` records go; `process.stderr` by default. */
  readonly stderr?: ConsoleStream;
}

/** Width of the widest level name, so the messages of a pretty output line up. */
const PRETTY_LEVEL_WIDTH = 5;

/**
 * Transport that writes each record as one line to the standard output, or to the standard error
 * for `error` and `fatal`.
 *
 * @remarks
 * Each record is written with a single `write` call holding the whole line and its line break, so
 * lines from concurrent writers do not interleave. A record below the transport's threshold is not
 * formatted at all. A stream that throws is not contained here: the logger catches it, counts it
 * and reports its first failure.
 *
 * @example
 * ```ts
 * import { ConsoleTransport, createLogger } from '@nicollasfrazao/logline';
 *
 * const logger = createLogger({
 *   transports: [new ConsoleTransport({ format: 'pretty' })],
 * });
 *
 * logger.info('server started', { port: 3000 });
 * ```
 */
export class ConsoleTransport implements Transport {
  /** {@inheritDoc Transport.level} */
  readonly level: LogLevel;

  readonly #format: ConsoleFormat;

  readonly #stdout: ConsoleStream;

  readonly #stderr: ConsoleStream;

  /**
   * Creates the transport; with no options it writes JSON lines of every level to `process.stdout`
   * and `process.stderr`.
   *
   * @param options - The threshold, the format and the streams.
   */
  constructor(options: ConsoleTransportOptions = {}) {
    this.level = options.level ?? 'trace';
    this.#format = options.format ?? 'json';
    this.#stdout = options.stdout ?? process.stdout;
    this.#stderr = options.stderr ?? process.stderr;
  }

  /** {@inheritDoc Transport.write} */
  readonly write = (record: LogRecord): void => {
    if (!isEnabled(
      record.level,
      this.level,
    )) {
      return;
    }

    const line = this.#format === 'pretty' ? prettyLine(record) : record.toLine();

    const stream = isEnabled(
      record.level,
      'error',
    )
      ? this.#stderr
      : this.#stdout;

    stream.write(`${line}\n`);
  };
}

/**
 * Writes a record for a person: the time, the level in upper case, the message, then the fields and
 * the error as one JSON object, left out when empty.
 */
function prettyLine(record: LogRecord): string {
  const details: Record<string, JsonValue> = {};

  for (const [
    key,
    value,
  ] of Object.entries(record.fields)) {
    if (!RESERVED_KEYS.has(key)) {
      setOwnProperty(
        details,
        key,
        value,
      );
    }
  }

  if (record.error !== undefined) {
    details.error = record.error;
  }

  const head = `${record.time} ${record.level.toUpperCase().padEnd(PRETTY_LEVEL_WIDTH)} ${record.message}`;

  return Object.keys(details).length === 0 ? head : `${head} ${JSON.stringify(details)}`;
}
