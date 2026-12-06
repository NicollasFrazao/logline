/**
 * Log levels, from the most verbose to the most severe, with their numeric severities.
 */
export const LEVEL_SEVERITY = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
} as const satisfies Record<string, number>;

/** A log level name. */
export type LogLevel = keyof typeof LEVEL_SEVERITY;

/** Every log level, ordered from the least to the most severe. */
export const LOG_LEVELS: readonly LogLevel[] = Object.freeze(
  (Object.keys(LEVEL_SEVERITY) as LogLevel[]).sort((
    left,
    right,
  ) => LEVEL_SEVERITY[left] - LEVEL_SEVERITY[right]),
);

/** Narrows an unknown value to a log level. */
export function isLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && Object.hasOwn(
    LEVEL_SEVERITY,
    value,
  );
}

/** Tells whether a record of `level` passes `threshold`: its severity is at least the threshold's. */
export function isEnabled(
  level: LogLevel,
  threshold: LogLevel,
): boolean {
  return LEVEL_SEVERITY[level] >= LEVEL_SEVERITY[threshold];
}
