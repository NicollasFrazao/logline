/**
 * Writes `value` as an own, enumerable property of `target`, even when `key` is `__proto__`.
 *
 * @remarks
 * A plain assignment to `__proto__` replaces the prototype of `target` instead of adding a key: a
 * value read from an untrusted object could then pollute the output object.
 */
export function setOwnProperty(
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): void {
  Object.defineProperty(
    target,
    key,
    {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    },
  );
}

/**
 * Reads `key` from `source`, giving `fallback` when the read throws, as a getter or a proxy can.
 */
export function readGuarded(
  source: object,
  key: PropertyKey,
  fallback: unknown,
): unknown {
  try {
    return Reflect.get(
      source,
      key,
    );
  } catch {
    return fallback;
  }
}

/**
 * Lists the own enumerable string keys of `source`, or none when listing them throws, as a proxy
 * can.
 */
export function ownEnumerableKeys(source: object): string[] {
  try {
    return Object.keys(source);
  } catch {
    return [];
  }
}
