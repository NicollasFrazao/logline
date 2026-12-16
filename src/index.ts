import { createLogger as createCoreLogger } from './application/logger.js';
import type { LogFields, Logger } from './application/logger.js';
import type { Transport, TransportFailure } from './application/transport.js';
import { isLevel } from './domain/level.js';
import type { LogLevel } from './domain/level.js';
import { createRedactor } from './domain/redaction.js';
import type { RedactionOptions, Redactor } from './domain/redaction.js';
import type { JsonValue } from './domain/safe-json.js';
import { safeString } from './domain/serialize-error.js';
import { ConsoleTransport } from './infrastructure/console-transport.js';
import { emptyContextSource, systemClock } from './infrastructure/system-clock.js';

export type { ErrorCall, LogFields, Logger } from './application/logger.js';
export type { Transport } from './application/transport.js';
export { LEVEL_SEVERITY, LOG_LEVELS, isEnabled, isLevel } from './domain/level.js';
export type { LogLevel } from './domain/level.js';
export type { JsonObject, LogRecord } from './domain/log-record.js';
export type { CensorMode, KeyMatchMode, RedactionOptions } from './domain/redaction.js';
export type { JsonValue } from './domain/safe-json.js';
export type { SerializedError } from './domain/serialize-error.js';
export { ConsoleTransport } from './infrastructure/console-transport.js';
export type { ConsoleFormat, ConsoleStream, ConsoleTransportOptions } from './infrastructure/console-transport.js';

/**
 * Settings of {@link createLogger}; every one is optional, and the environment fills in what is left
 * out.
 *
 * @example
 * ```ts
 * import { createLogger, type LoggerOptions } from '@nicollasfrazao/logline';
 *
 * const options: LoggerOptions = {
 *   level: 'debug',
 *   service: 'orders-api',
 *   redact: { paths: ['user.email'] },
 * };
 *
 * const logger = createLogger(options);
 * ```
 */
export interface LoggerOptions {
  /**
   * The least severe level the logger writes; when absent, `LOG_LEVEL` if it names a level, else
   * `info`.
   */
  readonly level?: LogLevel;

  /** The `service` field of every record; `LOG_SERVICE` when absent, and left out when neither is set. */
  readonly service?: string;

  /** The `environment` field of every record; `NODE_ENV` when absent, and left out when neither is set. */
  readonly environment?: string;

  /** Where the records go; one {@link ConsoleTransport} with its defaults when absent. */
  readonly transports?: readonly Transport[];

  /**
   * Redaction rules added to the default ones (or replacing them with `defaults: false`), or `false`
   * to write every value as it is.
   */
  readonly redact?: RedactionOptions | false;

  /** Fields added to every record, after `service` and `environment`; a binding with their key wins. */
  readonly bindings?: LogFields;
}

/** The level of a logger configured with neither `level` nor a valid `LOG_LEVEL`. */
const DEFAULT_LEVEL: LogLevel = 'info';

/** The redactor of `redact: false`, which hands every tree back unchanged. */
const NO_REDACTION: Redactor = Object.freeze({ redact: (value: JsonValue) => value });

/**
 * Creates a {@link Logger} that writes redacted JSON lines, by default to the console.
 *
 * @remarks
 * This is the only place the package reads the environment: `LOG_LEVEL`, `LOG_SERVICE` and
 * `NODE_ENV`, once, here. A `LOG_LEVEL` that names no level (compared in lower case) is ignored. The
 * first failure of each transport is written to `process.stderr`; logging never throws at the
 * caller.
 *
 * @param options - The threshold, the base fields, the transports and the redaction rules.
 *
 * @returns A logger with no bindings other than the base fields and `bindings`.
 *
 * @throws {RangeError} When `level` is not a level name, or a redaction path is empty or has an empty
 * segment.
 *
 * @example
 * ```ts
 * import { createLogger } from '@nicollasfrazao/logline';
 *
 * const logger = createLogger({ service: 'orders-api' });
 *
 * logger.info('order created', { orderId: 'o-42' });
 * logger.error(new Error('payment refused'), 'checkout failed');
 * ```
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const level = options.level ?? levelFromEnvironment();

  if (!isLevel(level)) {
    throw new RangeError(`Invalid log level "${safeString(level)}".`);
  }

  const logger = createCoreLogger({
    level,
    transports: options.transports ?? [new ConsoleTransport()],
    clock: systemClock,
    contextSource: emptyContextSource,
    reportError: reportToStandardError,
    redactor: options.redact === false ? NO_REDACTION : createRedactor(options.redact),
  });

  const baseFields: Record<string, unknown> = {};
  const service = options.service ?? environmentValue('LOG_SERVICE');
  const environment = options.environment ?? environmentValue('NODE_ENV');

  if (service !== undefined) {
    baseFields.service = service;
  }

  if (environment !== undefined) {
    baseFields.environment = environment;
  }

  return logger.child({
    ...baseFields,
    ...options.bindings,
  });
}

function levelFromEnvironment(): LogLevel {
  const value = environmentValue('LOG_LEVEL')?.toLowerCase();

  return isLevel(value) ? value : DEFAULT_LEVEL;
}

/** Reads a variable of the environment, taking an empty one as absent. */
function environmentValue(name: string): string | undefined {
  const value = process.env[name];

  return value === '' ? undefined : value;
}

function reportToStandardError(failure: TransportFailure): void {
  process.stderr.write(`logline: a transport failed to ${failure.operation}: ${safeString(failure.error)}\n`);
}
