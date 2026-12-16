import { LEVEL_SEVERITY, LOG_LEVELS } from '../domain/level.js';
import type { LogLevel } from '../domain/level.js';
import { NO_BINDINGS, createLogRecord, isJsonObject, serializeBindings } from '../domain/log-record.js';
import type { JsonObject, LogRecord, SerializedBindings } from '../domain/log-record.js';
import { setOwnProperty } from '../domain/own-property.js';
import { createRedactor } from '../domain/redaction.js';
import type { Redactor } from '../domain/redaction.js';
import type { JsonValue } from '../domain/safe-json.js';
import { toPlain } from '../domain/safe-json.js';
import { serializeError } from '../domain/serialize-error.js';

import type { Clock } from './clock.js';
import type { ContextSource } from './context-source.js';
import type { ErrorReporter, Transport, TransportFailure } from './transport.js';

/**
 * Values a caller attaches to a record or a logger, keyed by name; anything is accepted and made
 * JSON-safe.
 *
 * @example
 * ```ts
 * import { createLogger, type LogFields } from '@nicollasfrazao/logline';
 *
 * const fields: LogFields = { orderId: 'o-42', amountCents: 1999 };
 *
 * createLogger().info('order paid', fields);
 * ```
 */
export type LogFields = Readonly<Record<string, unknown>>;

/**
 * What a logger is built from: its threshold, its transports and the ports it reads.
 */
export interface LoggerOptions {
  /** The least severe level the logger writes; each transport may raise it for itself. */
  readonly level: LogLevel;

  /** Where the records go; each receives the same frozen record. */
  readonly transports: readonly Transport[];

  /** Where the time of each record comes from. */
  readonly clock: Clock;

  /** Told of the first failure of each transport. */
  readonly reportError: ErrorReporter;

  /** Where the ambient fields of each record come from; none when absent. */
  readonly contextSource?: ContextSource;

  /** The redaction rules; `createRedactor()` (the default rules) when absent. */
  readonly redactor?: Redactor;
}

/**
 * Writes records at six levels to its transports, after redacting them.
 *
 * @remarks
 * A call below the threshold returns before building anything: no record, no clock reading, no
 * context lookup. A logger never throws because of a transport.
 *
 * @example
 * ```ts
 * import { createLogger, type Logger } from '@nicollasfrazao/logline';
 *
 * const logger: Logger = createLogger();
 * const requestLogger = logger.child({ requestId: 'r-1' });
 *
 * requestLogger.warn('slow query', { durationMs: 1200 });
 * await logger.flush();
 * ```
 */
export interface Logger {
  /** Writes a record at `trace`, with optional fields. */
  readonly trace: (message: string, fields?: LogFields) => void;

  /** Writes a record at `debug`, with optional fields. */
  readonly debug: (message: string, fields?: LogFields) => void;

  /** Writes a record at `info`, with optional fields. */
  readonly info: (message: string, fields?: LogFields) => void;

  /** Writes a record at `warn`, with optional fields. */
  readonly warn: (message: string, fields?: LogFields) => void;

  /**
   * Writes a record at `error`: either a message with fields, or an error followed by an optional
   * message (the error's own message when absent) and fields. A string followed by a string is a
   * thrown string and its message.
   */
  readonly error: ErrorCall;

  /** Writes a record at `fatal`, with the same forms as `error`. */
  readonly fatal: ErrorCall;

  /**
   * Creates a logger that writes every record with `bindings` added, on top of this logger's own.
   *
   * @remarks
   * The bindings are redacted and serialized once, here. A call field with the same key wins over a
   * binding, and a binding over the request context. The child shares this logger's transports,
   * threshold and failure count.
   */
  readonly child: (bindings: LogFields) => Logger;

  /** Tells whether a call at `level` would reach at least one transport. */
  readonly isLevelEnabled: (level: LogLevel) => boolean;

  /**
   * Flushes every transport and waits for all of them; a transport that fails is reported, not
   * thrown.
   */
  readonly flush: () => Promise<void>;

  /**
   * Closes every transport and waits for all of them; a transport that fails is reported, not
   * thrown.
   */
  readonly close: () => Promise<void>;

  /** How many times a transport has thrown or rejected since the logger was created. */
  readonly failureCount: number;
}

/**
 * Call forms of `error` and `fatal`: a message with fields, or an error with an optional message
 * and fields.
 *
 * @example
 * ```ts
 * import { createLogger, type ErrorCall } from '@nicollasfrazao/logline';
 *
 * const logError: ErrorCall = createLogger().error;
 *
 * logError('cache unavailable', { cache: 'redis' });
 * logError(new Error('timeout'), 'payment failed', { orderId: 'o-42' });
 * ```
 */
export interface ErrorCall {
  (message: string, fields?: LogFields): void;
  (error: unknown, message?: string, fields?: LogFields): void;
}

/**
 * Creates a {@link Logger} with no bindings.
 *
 * @remarks
 * Each transport's threshold is read once, here: a level is enabled when it passes the logger's
 * threshold and at least one transport's.
 */
export function createLogger(options: LoggerOptions): Logger {
  return new CoreLogger(
    new LoggerCore(options),
    NO_BINDINGS,
  );
}

/** Stands for "no error" in a call, since `undefined` can be thrown and logged too. */
const NO_ERROR = Symbol('no error');

const EMPTY_FIELDS: JsonObject = Object.freeze({});

/** A transport, with its threshold and failures. */
interface Target {
  readonly transport: Transport;
  readonly severity: number;
  failures: number;
}

/** What a logger and all its children share. */
class LoggerCore {
  readonly enabled: Readonly<Record<LogLevel, boolean>>;

  readonly clock: Clock;

  readonly contextSource: ContextSource | undefined;

  readonly redactor: Redactor;

  failureCount = 0;

  readonly #targets: readonly Target[];

  readonly #reportError: ErrorReporter;

  constructor(options: LoggerOptions) {
    this.clock = options.clock;
    this.contextSource = options.contextSource;
    this.redactor = options.redactor ?? createRedactor();
    this.#reportError = options.reportError;

    this.#targets = options.transports.map((transport) => ({
      transport,
      severity: Math.max(
        LEVEL_SEVERITY[transport.level],
        LEVEL_SEVERITY[options.level],
      ),
      failures: 0,
    }));

    const enabled: Partial<Record<LogLevel, boolean>> = {};

    for (const level of LOG_LEVELS) {
      enabled[level] = this.#targets.some((target) => LEVEL_SEVERITY[level] >= target.severity);
    }

    this.enabled = Object.freeze(enabled as Record<LogLevel, boolean>);
  }

  /** Hands the record to every transport whose threshold it passes, containing what they throw. */
  deliver(record: LogRecord): void {
    const severity = LEVEL_SEVERITY[record.level];

    for (const target of this.#targets) {
      if (severity >= target.severity) {
        try {
          target.transport.write(record);
        } catch (error) {
          this.#fail(
            target,
            'write',
            error,
          );
        }
      }
    }
  }

  /** Runs `flush` or `close` on every transport that has it, and waits for all of them. */
  async settle(operation: 'flush' | 'close'): Promise<void> {
    await Promise.all(this.#targets.map(async (target) => {
      try {
        await target.transport[operation]?.();
      } catch (error) {
        this.#fail(
          target,
          operation,
          error,
        );
      }
    }));
  }

  #fail(
    target: Target,
    operation: TransportFailure['operation'],
    error: unknown,
  ): void {
    target.failures += 1;
    this.failureCount += 1;

    if (target.failures > 1) {
      return;
    }

    try {
      this.#reportError({
        transport: target.transport,
        operation,
        error,
      });
    } catch {
      // A reporter that throws must not reach the caller: logging never interrupts it.
    }
  }
}

class CoreLogger implements Logger {
  readonly #core: LoggerCore;

  readonly #bindings: SerializedBindings;

  constructor(
    core: LoggerCore,
    bindings: SerializedBindings,
  ) {
    this.#core = core;
    this.#bindings = bindings;
  }

  get failureCount(): number {
    return this.#core.failureCount;
  }

  readonly trace = (
    message: string,
    fields?: LogFields,
  ): void => {
    if (this.#core.enabled.trace) {
      this.#write(
        'trace',
        message,
        fields,
        NO_ERROR,
      );
    }
  };

  readonly debug = (
    message: string,
    fields?: LogFields,
  ): void => {
    if (this.#core.enabled.debug) {
      this.#write(
        'debug',
        message,
        fields,
        NO_ERROR,
      );
    }
  };

  readonly info = (
    message: string,
    fields?: LogFields,
  ): void => {
    if (this.#core.enabled.info) {
      this.#write(
        'info',
        message,
        fields,
        NO_ERROR,
      );
    }
  };

  readonly warn = (
    message: string,
    fields?: LogFields,
  ): void => {
    if (this.#core.enabled.warn) {
      this.#write(
        'warn',
        message,
        fields,
        NO_ERROR,
      );
    }
  };

  readonly error: ErrorCall = (
    first: unknown,
    second?: string | LogFields,
    third?: LogFields,
  ): void => {
    if (this.#core.enabled.error) {
      this.#writeErrorCall(
        'error',
        first,
        second,
        third,
      );
    }
  };

  readonly fatal: ErrorCall = (
    first: unknown,
    second?: string | LogFields,
    third?: LogFields,
  ): void => {
    if (this.#core.enabled.fatal) {
      this.#writeErrorCall(
        'fatal',
        first,
        second,
        third,
      );
    }
  };

  readonly child = (bindings: LogFields): Logger => new CoreLogger(
    this.#core,
    serializeBindings(
      this.#bindings,
      this.#redactFields(bindings),
    ),
  );

  readonly isLevelEnabled = (level: LogLevel): boolean => this.#core.enabled[level];

  readonly flush = (): Promise<void> => this.#core.settle('flush');

  readonly close = (): Promise<void> => this.#core.settle('close');

  #writeErrorCall(
    level: LogLevel,
    first: unknown,
    second: string | LogFields | undefined,
    third: LogFields | undefined,
  ): void {
    // A string followed by a string can only be a thrown string and its message.
    if (
      typeof first === 'string'
      && typeof second !== 'string'
    ) {
      this.#write(
        level,
        first,
        second,
        NO_ERROR,
      );

      return;
    }

    this.#write(
      level,
      typeof second === 'string' ? second : undefined,
      third,
      first,
    );
  }

  #write(
    level: LogLevel,
    message: string | undefined,
    fields: LogFields | undefined,
    error: unknown,
  ): void {
    const core = this.#core;
    const redactedError = error === NO_ERROR ? undefined : this.#redactError(error);

    core.deliver(createLogRecord({
      time: core.clock.now().toISOString(),
      level,
      message: message ?? defaultMessage(redactedError),
      bindings: this.#bindings,
      fields: this.#callFields(fields),
      error: redactedError,
    }));
  }

  /**
   * Merges the request context, minus the keys of the bindings, with the call's fields, and redacts
   * the result.
   */
  #callFields(fields: LogFields | undefined): JsonObject {
    const context = this.#core.contextSource?.fields();

    if (
      context === undefined
      && fields === undefined
    ) {
      return EMPTY_FIELDS;
    }

    const merged: Record<string, JsonValue> = {};

    for (const [
      key,
      value,
    ] of Object.entries(plainObject(context))) {
      if (!Object.hasOwn(
        this.#bindings.fields,
        key,
      )) {
        setOwnProperty(
          merged,
          key,
          value,
        );
      }
    }

    for (const [
      key,
      value,
    ] of Object.entries(plainObject(fields))) {
      setOwnProperty(
        merged,
        key,
        value,
      );
    }

    return redactObject(
      this.#core.redactor,
      merged,
    );
  }

  #redactFields(fields: LogFields): JsonObject {
    return redactObject(
      this.#core.redactor,
      plainObject(fields),
    );
  }

  /**
   * Serializes and redacts an error under the key `error`, so a redaction path such as
   * `error.code` applies to it.
   */
  #redactError(error: unknown): JsonObject {
    const redacted = redactObject(
      this.#core.redactor,
      { error: plainObject(serializeError(error)) },
    ).error;

    return isJsonObject(redacted) ? redacted : EMPTY_FIELDS;
  }
}

/**
 * Makes a caller's fields JSON-safe; anything that does not become a plain object (an array, a
 * placeholder) gives no fields.
 */
function plainObject(fields: LogFields | undefined): JsonObject {
  if (fields === undefined) {
    return EMPTY_FIELDS;
  }

  const plain = toPlain(fields);

  return isJsonObject(plain) ? plain : EMPTY_FIELDS;
}

function redactObject(
  redactor: Redactor,
  fields: JsonObject,
): JsonObject {
  const redacted = redactor.redact(fields);

  return isJsonObject(redacted) ? redacted : EMPTY_FIELDS;
}

function defaultMessage(error: JsonObject | undefined): string {
  const message = error?.message;

  return typeof message === 'string' ? message : '';
}
