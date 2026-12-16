import type { LogLevel } from './level.js';
import { setOwnProperty } from './own-property.js';
import type { JsonValue } from './safe-json.js';

/**
 * Plain object of JSON-safe values keyed by name, as the fields of a record are.
 *
 * @example
 * ```ts
 * import type { JsonObject } from '@nicollasfrazao/logline';
 *
 * const fields: JsonObject = { status: 200, tags: ['api'], user: { id: 'u-1' } };
 * ```
 */
export type JsonObject = Readonly<Record<string, JsonValue>>;

/**
 * Keys a record writes at the top of its line itself; a field with one of these names is left out
 * of the line, so the record's own value wins.
 */
export const RESERVED_KEYS: ReadonlySet<string> = new Set([
  'time',
  'level',
  'message',
  'error',
]);

/**
 * One log entry, redacted and JSON-safe, shared by every transport of a logger.
 *
 * @remarks
 * The record is frozen all the way down, its `fields`, their nested values and its `error`
 * included: a transport cannot change what the next transport, or a later record, receives.
 *
 * @example
 * ```ts
 * import { createLogger, type LogRecord } from '@nicollasfrazao/logline';
 *
 * const logger = createLogger({
 *   transports: [
 *     {
 *       level: 'info',
 *       write: (record: LogRecord) => {
 *         console.log(record.level, record.message, record.fields);
 *       },
 *     },
 *   ],
 * });
 *
 * logger.info('served', { status: 200 });
 * ```
 */
export interface LogRecord {
  /** When the call was made, as an ISO 8601 string in UTC. */
  readonly time: string;

  /** How severe the record is. */
  readonly level: LogLevel;

  /** The text of the call. */
  readonly message: string;

  /**
   * The bindings of the logger, the request context and the call's fields, merged in that order of
   * precedence (a call field wins over a binding, a binding over the context), already redacted.
   */
  readonly fields: JsonObject;

  /** The serialized error of the call, already redacted, when the call carried one. */
  readonly error?: JsonObject;

  /**
   * Gives the record as one JSON line, without the line break; computed on the first call and
   * shared by every later one.
   *
   * @remarks
   * The line holds `time`, `level` (the name), `message`, then every field whose key is not one of
   * the reserved keys (`time`, `level`, `message`, `error`), then `error` when present (ADR 0004).
   */
  readonly toLine: () => string;
}

/**
 * Bindings of a logger, redacted and serialized once, then reused by every record it writes.
 */
export interface SerializedBindings {
  /** The bindings as a plain, redacted object. */
  readonly fields: JsonObject;

  /**
   * The bindings without the reserved keys, as the inside of a JSON object (no braces), or an empty
   * string when there are none.
   */
  readonly fragment: string;
}

/**
 * Parts a {@link LogRecord} is built from.
 */
export interface LogRecordParts {
  /** When the call was made, as an ISO 8601 string. */
  readonly time: string;

  /** How severe the record is. */
  readonly level: LogLevel;

  /** The text of the call. */
  readonly message: string;

  /** The logger's bindings, serialized once. */
  readonly bindings: SerializedBindings;

  /** The request context and the call's fields, merged and redacted; they win over the bindings. */
  readonly fields: JsonObject;

  /** The serialized and redacted error of the call, when there is one. */
  readonly error?: JsonObject | undefined;
}

const EMPTY_OBJECT: JsonObject = Object.freeze({});

/** Bindings of a logger that has none. */
export const NO_BINDINGS: SerializedBindings = Object.freeze({
  fields: EMPTY_OBJECT,
  fragment: '',
});

/**
 * Tells whether a plain value is an object rather than an array, a primitive or `null`.
 */
export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object'
    && value !== null
    && !Array.isArray(value);
}

/**
 * Serializes bindings once, on top of a parent's: a child's binding wins over its parent's with the
 * same key.
 *
 * @remarks
 * `added` is frozen all the way down, in place: it must be a fresh tree, such as the redactor
 * returns, never the caller's own object.
 *
 * @param parent - The bindings of the parent logger.
 * @param added - The child's own bindings, already plain and redacted.
 *
 * @returns The merged bindings, with their fragment of the line.
 */
export function serializeBindings(
  parent: SerializedBindings,
  added: JsonObject,
): SerializedBindings {
  const fields = Object.freeze(mergeObjects(
    parent.fields,
    deepFreeze(added),
  ));

  return Object.freeze({
    fields,
    fragment: lineFragment(fields),
  });
}

/**
 * Builds a frozen {@link LogRecord} whose line is computed once, on demand.
 *
 * @remarks
 * When no call or context field has the key of a binding, the line reuses the bindings' fragment
 * instead of serializing them again; otherwise the merged fields are serialized whole. The call's
 * `fields` and `error` are frozen all the way down, in place: they must be fresh trees, such as the
 * redactor returns, never the caller's own objects.
 */
export function createLogRecord(parts: LogRecordParts): LogRecord {
  const {
    time,
    level,
    message,
    bindings,
    fields,
    error,
  } = parts;

  const merged = Object.freeze(mergeObjects(
    bindings.fields,
    deepFreeze(fields),
  ));

  let line: string | undefined;

  const toLine = (): string => {
    line ??= writeLine(
      parts,
      merged,
    );

    return line;
  };

  return Object.freeze({
    time,
    level,
    message,
    fields: merged,
    ...(error === undefined ? {} : { error: deepFreeze(error) }),
    toLine,
  });
}

/**
 * Freezes a plain tree and every object and array inside it, so that no transport can change a
 * value another transport, or a later record sharing the bindings, also reads.
 */
function deepFreeze<T extends JsonValue>(value: T): T {
  if (
    value === null
    || typeof value !== 'object'
  ) {
    return value;
  }

  for (const nested of Object.values(value)) {
    deepFreeze(nested);
  }

  return Object.freeze(value);
}

function writeLine(
  parts: LogRecordParts,
  merged: JsonObject,
): string {
  const header = [
    `"time":${JSON.stringify(parts.time)}`,
    `"level":${JSON.stringify(parts.level)}`,
    `"message":${JSON.stringify(parts.message)}`,
  ];

  const body = sharesKey(
    parts.bindings.fields,
    parts.fields,
  )
    ? [lineFragment(merged)]
    : [
        parts.bindings.fragment,
        lineFragment(parts.fields),
      ];

  const trailer = parts.error === undefined ? [] : [`"error":${JSON.stringify(parts.error)}`];

  return `{${[
    ...header,
    ...body,
    ...trailer,
  ].filter((part) => part !== '').join(',')}}`;
}

function sharesKey(
  bindings: JsonObject,
  fields: JsonObject,
): boolean {
  return Object.keys(fields).some((key) => Object.hasOwn(
    bindings,
    key,
  ));
}

/**
 * Writes the entries of `fields` whose keys are not reserved as the inside of a JSON object.
 *
 * @returns The entries without the braces, or an empty string when none is left.
 */
function lineFragment(fields: JsonObject): string {
  const kept: Record<string, JsonValue> = {};

  for (const [
    key,
    value,
  ] of Object.entries(fields)) {
    if (!RESERVED_KEYS.has(key)) {
      setOwnProperty(
        kept,
        key,
        value,
      );
    }
  }

  return JSON.stringify(kept).slice(
    1,
    -1,
  );
}

/**
 * Copies `base` and then `over` into a new object; a key of `over` keeps its place in `base` and
 * takes the value of `over`.
 */
function mergeObjects(
  base: JsonObject,
  over: JsonObject,
): JsonObject {
  if (Object.keys(over).length === 0) {
    return base;
  }

  const merged: Record<string, JsonValue> = {};

  for (const source of [
    base,
    over,
  ]) {
    for (const [
      key,
      value,
    ] of Object.entries(source)) {
      setOwnProperty(
        merged,
        key,
        value,
      );
    }
  }

  return merged;
}
