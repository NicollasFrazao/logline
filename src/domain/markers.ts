/**
 * Placeholders written in place of a value that cannot be serialized as it is, or must not be.
 *
 * @remarks
 * A placeholder keeps the record one valid JSON line: the value it replaces is lost, and the
 * placeholder says why.
 */
export const PLACEHOLDER = {
  /** A reference back to a container that is still being serialized. */
  circular: '[Circular]',

  /** A container nested deeper than the limit, or a `cause` chain longer than its limit. */
  truncated: '[Truncated]',

  /** A value whose reading or conversion threw: a getter, a `toJSON()` or a `String()`. */
  unserializable: '[Unserializable]',

  /** A value removed by redaction: a secret, a personal datum, a credential. */
  redacted: '[REDACTED]',
} as const;
