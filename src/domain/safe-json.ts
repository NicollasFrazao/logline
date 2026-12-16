import { PLACEHOLDER } from './markers.js';
import { ownEnumerableKeys, readGuarded, setOwnProperty } from './own-property.js';
import { isError, safeString, serializeError } from './serialize-error.js';

const DEFAULT_MAX_DEPTH = 10;

const BUFFER_TYPE = 'Buffer';

/** Read in place of `toJSON` when its getter throws, to tell that apart from an absent `toJSON`. */
const READ_FAILED = Symbol('read failed');

/**
 * Value that `JSON.stringify` writes as it is: no cycle, no `bigint`, no function, no `undefined`.
 *
 * @example
 * ```ts
 * import type { JsonValue } from '@nicollasfrazao/logline';
 *
 * const value: JsonValue = { ok: true, count: 3, tags: ['a', 'b'], missing: null };
 * ```
 */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/**
 * Limits of {@link toPlain} and {@link toJson}.
 */
export interface SafeJsonOptions {
  /**
   * How many containers (objects, arrays, maps, sets, errors) may nest, the outermost included,
   * before the next one is written as `[Truncated]`; 10 by default.
   */
  readonly maxDepth?: number;
}

/** State shared by one walk of a value. */
interface Walk {
  readonly maxDepth: number;

  /** The containers on the path from the root to the value being walked. */
  readonly ancestors: Set<object>;
}

/**
 * Turns any value into a tree that `JSON.stringify` writes without throwing; never throws itself.
 *
 * @remarks
 * Follows the rules of `JSON.stringify`, `toJSON()` included, and adds its own: a cycle becomes
 * `[Circular]` (a value seen twice on different branches is not a cycle), a container nested deeper
 * than `maxDepth` becomes `[Truncated]`, and a `toJSON()` or a getter that throws becomes
 * `[Unserializable]`. A `bigint` becomes a string, a non-finite number `null`, a `Map` an object, a
 * `Set` an array, a `Uint8Array` or `Buffer` `{ type: 'Buffer', length }`, and an error goes through
 * {@link serializeError}. Functions, symbols and `undefined` are left out of objects and written as
 * `null` in arrays, as `JSON.stringify` does.
 *
 * @param value - Anything a caller may log.
 * @param options - The nesting limit.
 *
 * @returns The JSON-safe tree, or `undefined` when the value itself has no JSON form (a function, a
 * symbol, `undefined`).
 */
export function toPlain(
  value: unknown,
  options: SafeJsonOptions = {},
): JsonValue | undefined {
  return walkValue(
    value,
    '',
    1,
    {
      maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH,
      ancestors: new Set(),
    },
  );
}

/**
 * Writes any value as a JSON string with the rules of {@link toPlain}; never throws.
 *
 * @param value - Anything a caller may log.
 * @param options - The nesting limit.
 *
 * @returns A string that `JSON.parse` reads back; `null` for a value with no JSON form.
 */
export function toJson(
  value: unknown,
  options: SafeJsonOptions = {},
): string {
  const plain = toPlain(
    value,
    options,
  );

  return plain === undefined ? 'null' : JSON.stringify(plain);
}

/**
 * Walks one value, keeping its siblings safe from anything it throws.
 *
 * @returns The JSON-safe form, `[Unserializable]` when walking it threw, or `undefined` when it has
 * no JSON form.
 */
function walkValue(
  value: unknown,
  key: string,
  depth: number,
  walk: Walk,
): JsonValue | undefined {
  try {
    return hasToJsonCandidate(value)
      ? walkWithToJson(
          value,
          key,
          depth,
          walk,
        )
      : walkWithoutToJson(
          value,
          depth,
          walk,
        );
  } catch {
    // A proxy trap or an iterator that throws; the value is lost, its siblings are kept.
    return PLACEHOLDER.unserializable;
  }
}

function hasToJsonCandidate(value: unknown): value is object {
  // A Buffer's own toJSON lists every byte; the summary is written instead.
  return (typeof value === 'object' && value !== null && !(value instanceof Uint8Array))
    || typeof value === 'function';
}

/**
 * Walks what the value's `toJSON()` gives, or the value itself when it has none.
 *
 * @returns The JSON-safe form of the replacement, or `[Unserializable]` when `toJSON` throws.
 */
function walkWithToJson(
  value: object,
  key: string,
  depth: number,
  walk: Walk,
): JsonValue | undefined {
  const toJsonMethod = readGuarded(
    value,
    'toJSON',
    READ_FAILED,
  );

  if (toJsonMethod === READ_FAILED) {
    return PLACEHOLDER.unserializable;
  }

  if (typeof toJsonMethod !== 'function') {
    return walkWithoutToJson(
      value,
      depth,
      walk,
    );
  }

  let replacement: unknown;

  try {
    replacement = Reflect.apply(
      toJsonMethod,
      value,
      [key],
    );
  } catch {
    return PLACEHOLDER.unserializable;
  }

  return walkWithoutToJson(
    replacement,
    depth,
    walk,
  );
}

/**
 * Walks a value with the rules of each type, without looking for `toJSON`.
 *
 * @returns A primitive, a container's JSON-safe form, or `undefined` for a value with no JSON form.
 */
function walkWithoutToJson(
  value: unknown,
  depth: number,
  walk: Walk,
): JsonValue | undefined {
  switch (typeof value) {
    case 'string': {
      return value;
    }

    case 'boolean': {
      return value;
    }

    case 'number': {
      return Number.isFinite(value) ? value : null;
    }

    case 'bigint': {
      return value.toString();
    }

    case 'object': {
      return value === null
        ? null
        : walkContainer(
            value,
            depth,
            walk,
          );
    }

    default: {
      return undefined;
    }
  }
}

/**
 * Walks an object, an array, a map, a set, an error or a byte array, within the cycle and depth
 * limits.
 *
 * @returns The JSON-safe container, a Buffer summary, or the placeholder of the limit it broke.
 */
function walkContainer(
  value: object,
  depth: number,
  walk: Walk,
): JsonValue {
  if (value instanceof Uint8Array) {
    return {
      type: BUFFER_TYPE,
      length: value.byteLength,
    };
  }

  if (walk.ancestors.has(value)) {
    return PLACEHOLDER.circular;
  }

  if (depth > walk.maxDepth) {
    return PLACEHOLDER.truncated;
  }

  walk.ancestors.add(value);

  try {
    return walkChildren(
      value,
      depth,
      walk,
    );
  } finally {
    walk.ancestors.delete(value);
  }
}

function walkChildren(
  value: object,
  depth: number,
  walk: Walk,
): JsonValue {
  if (isError(value)) {
    return walkEntries(
      Object.entries(serializeError(value)),
      depth,
      walk,
    );
  }

  if (value instanceof Map) {
    return walkEntries(
      Array.from(
        value,
        ([
          entryKey,
          entryValue,
        ]: [unknown, unknown]) => [
          safeString(entryKey),
          entryValue,
        ] as const,
      ),
      depth,
      walk,
    );
  }

  if (value instanceof Set) {
    return walkItems(
      Array.from(value),
      depth,
      walk,
    );
  }

  if (Array.isArray(value)) {
    return walkItems(
      Array.from(
        { length: value.length },
        (
          _unused,
          index,
        ) => readGuarded(
          value,
          index,
          PLACEHOLDER.unserializable,
        ),
      ),
      depth,
      walk,
    );
  }

  return walkEntries(
    ownEnumerableKeys(value).map((key) => [
      key,
      readGuarded(
        value,
        key,
        PLACEHOLDER.unserializable,
      ),
    ] as const),
    depth,
    walk,
  );
}

function walkEntries(
  entries: readonly (readonly [string, unknown])[],
  depth: number,
  walk: Walk,
): JsonValue {
  const result: Record<string, JsonValue> = {};

  for (const [
    key,
    child,
  ] of entries) {
    const plain = walkValue(
      child,
      key,
      depth + 1,
      walk,
    );

    if (plain !== undefined) {
      setOwnProperty(
        result,
        key,
        plain,
      );
    }
  }

  return result;
}

function walkItems(
  items: readonly unknown[],
  depth: number,
  walk: Walk,
): JsonValue {
  return items.map((
    item,
    index,
  ) => walkValue(
    item,
    String(index),
    depth + 1,
    walk,
  ) ?? null);
}
