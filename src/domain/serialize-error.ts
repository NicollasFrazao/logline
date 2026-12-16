import { PLACEHOLDER } from './markers.js';
import { ownEnumerableKeys, readGuarded, setOwnProperty } from './own-property.js';

const DEFAULT_MAX_CAUSE_DEPTH = 5;

const ERROR_TAG = '[object Error]';

const NON_ERROR_NAME = 'NonError';

const FALLBACK_ERROR_NAME = 'Error';

/** Keys read on purpose, so the copy of the other own enumerable properties skips them. */
const DEDICATED_KEYS: ReadonlySet<string> = new Set([
  'name',
  'message',
  'stack',
  'code',
  'cause',
]);

/**
 * Limits of {@link serializeError}.
 */
export interface SerializeErrorOptions {
  /**
   * How many causes are serialized below the error before the next one is written as
   * `[Truncated]`; 5 by default.
   */
  readonly maxCauseDepth?: number;
}

/**
 * Plain object that stands for an error in a record: its name, message, stack, code, cause and
 * other own enumerable properties.
 *
 * @remarks
 * The other properties and a cause that is not an error are kept as they were, so that the safe
 * JSON walk turns them into JSON-safe values with its own rules.
 *
 * @example
 * ```ts
 * import type { SerializedError } from '@nicollasfrazao/logline';
 *
 * const error: SerializedError = {
 *   name: 'TypeError',
 *   message: 'amount must be a number',
 *   code: 'E_AMOUNT',
 * };
 * ```
 */
export interface SerializedError {
  /** The error's class name, `Error` when it has none, or `NonError` for a value that is not an error. */
  readonly name: string;

  /** The error's message, or `String(value)` for a value that is not an error. */
  readonly message: string;

  /** The stack trace, when the error has one. */
  readonly stack?: string;

  /** The error's `code`, such as `ENOENT`, when it has one. */
  readonly code?: unknown;

  /** The serialized cause, a placeholder when the chain is too long or loops, or a raw non-error cause. */
  readonly cause?: unknown;

  /** Any other own enumerable property of the error, kept raw. */
  readonly [key: string]: unknown;
}

/** State shared along one `cause` chain. */
interface CauseWalk {
  readonly maxCauseDepth: number;
  readonly chain: Set<object>;
}

/**
 * Tells whether `value` is an error, including one created in another realm (a `vm` context, a
 * worker), which `instanceof Error` does not recognise.
 */
export function isError(value: unknown): value is Error {
  try {
    return value instanceof Error || Object.prototype.toString.call(value) === ERROR_TAG;
  } catch {
    // A revoked proxy throws on both checks; it is not an error anyone can read.
    return false;
  }
}

/**
 * Converts any value to a string, giving `[Unserializable]` when the conversion throws.
 */
export function safeString(value: unknown): string {
  try {
    return String(value);
  } catch {
    return PLACEHOLDER.unserializable;
  }
}

/**
 * Turns an error, with its chain of causes, into a {@link SerializedError}; never throws.
 *
 * @remarks
 * A value that is not an error gives `{ name: 'NonError', message: String(value) }`. A cause chain
 * longer than `maxCauseDepth` ends with `[Truncated]`, and a cause that loops back to an error of
 * the chain is written as `[Circular]`. A property whose getter throws is written as
 * `[Unserializable]`.
 *
 * @param value - The error, or any value thrown in its place.
 * @param options - The limit of the cause chain.
 *
 * @returns A plain object whose other properties still need the safe JSON walk.
 */
export function serializeError(
  value: unknown,
  options: SerializeErrorOptions = {},
): SerializedError {
  return serializeAt(
    value,
    0,
    {
      maxCauseDepth: options.maxCauseDepth ?? DEFAULT_MAX_CAUSE_DEPTH,
      chain: new Set(),
    },
  );
}

function serializeAt(
  value: unknown,
  depth: number,
  walk: CauseWalk,
): SerializedError {
  if (!isError(value)) {
    return {
      name: NON_ERROR_NAME,
      message: safeString(value),
    };
  }

  walk.chain.add(value);

  const name = readGuarded(
    value,
    'name',
    PLACEHOLDER.unserializable,
  );

  const message = readGuarded(
    value,
    'message',
    PLACEHOLDER.unserializable,
  );

  const result: Record<string, unknown> = {
    name: typeof name === 'string' ? name : FALLBACK_ERROR_NAME,
    message: messageText(message),
  };

  const stack = readGuarded(
    value,
    'stack',
    PLACEHOLDER.unserializable,
  );

  if (typeof stack === 'string') {
    result.stack = stack;
  }

  const code = readGuarded(
    value,
    'code',
    PLACEHOLDER.unserializable,
  );

  if (code !== undefined) {
    result.code = code;
  }

  const cause = readGuarded(
    value,
    'cause',
    PLACEHOLDER.unserializable,
  );

  if (cause !== undefined) {
    result.cause = serializeCause(
      cause,
      depth,
      walk,
    );
  }

  copyOtherProperties(
    value,
    result,
  );

  return result as SerializedError;
}

function messageText(message: unknown): string {
  if (typeof message === 'string') {
    return message;
  }

  return message === undefined ? '' : safeString(message);
}

function serializeCause(
  cause: unknown,
  depth: number,
  walk: CauseWalk,
): unknown {
  if (!isError(cause)) {
    return cause;
  }

  if (walk.chain.has(cause)) {
    return PLACEHOLDER.circular;
  }

  if (depth >= walk.maxCauseDepth) {
    return PLACEHOLDER.truncated;
  }

  return serializeAt(
    cause,
    depth + 1,
    walk,
  );
}

function copyOtherProperties(
  error: Error,
  target: Record<string, unknown>,
): void {
  for (const key of ownEnumerableKeys(error)) {
    if (!DEDICATED_KEYS.has(key)) {
      setOwnProperty(
        target,
        key,
        readGuarded(
          error,
          key,
          PLACEHOLDER.unserializable,
        ),
      );
    }
  }
}
