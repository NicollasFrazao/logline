/**
 * Numeric severity of each log level, from the most verbose (`trace`) to the most severe (`fatal`).
 *
 * @remarks
 * The values are fixed: a record's severity is compared against a threshold, and changing one is a
 * breaking change.
 *
 * @example
 * ```ts
 * import { LEVEL_SEVERITY } from '@nicollasfrazao/logline';
 *
 * LEVEL_SEVERITY.warn; // 40
 * ```
 */
export const LEVEL_SEVERITY = {
  /** Step-by-step detail of a code path, usually off outside development. */
  trace: 10,

  /** Diagnostic detail for whoever investigates a problem. */
  debug: 20,

  /** Normal operation worth keeping: a request served, a job finished. */
  info: 30,

  /** Something unexpected that the service recovered from. */
  warn: 40,

  /** A failed operation that needs attention. */
  error: 50,

  /** A failure the process cannot continue after. */
  fatal: 60,
} as const satisfies Record<string, number>;

/**
 * Name of one of the six severities a record can carry, from `trace` to `fatal`.
 *
 * @example
 * ```ts
 * import type { LogLevel } from '@nicollasfrazao/logline';
 *
 * const threshold: LogLevel = 'info';
 * ```
 */
export type LogLevel = keyof typeof LEVEL_SEVERITY;

/**
 * Every level name, ordered from the least to the most severe, for listing or validating them.
 *
 * @example
 * ```ts
 * import { LOG_LEVELS } from '@nicollasfrazao/logline';
 *
 * LOG_LEVELS.join(', '); // 'trace, debug, info, warn, error, fatal'
 * ```
 */
export const LOG_LEVELS: readonly LogLevel[] = Object.freeze(
  (Object.keys(LEVEL_SEVERITY) as LogLevel[]).sort((
    left,
    right,
  ) => LEVEL_SEVERITY[left] - LEVEL_SEVERITY[right]),
);

/**
 * Checks that an untrusted value, such as an environment variable, names a log level.
 *
 * @example
 * ```ts
 * import { isLevel } from '@nicollasfrazao/logline';
 *
 * const configured = process.env.LOG_LEVEL;
 * const threshold = isLevel(configured) ? configured : 'info';
 * ```
 */
export function isLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && Object.hasOwn(
    LEVEL_SEVERITY,
    value,
  );
}

/**
 * Tells whether a record of `level` passes `threshold`, that is, whether its severity is at least
 * the threshold's.
 *
 * @example
 * ```ts
 * import { isEnabled } from '@nicollasfrazao/logline';
 *
 * isEnabled('warn', 'info'); // true
 * isEnabled('debug', 'info'); // false
 * ```
 */
export function isEnabled(
  level: LogLevel,
  threshold: LogLevel,
): boolean {
  return LEVEL_SEVERITY[level] >= LEVEL_SEVERITY[threshold];
}
