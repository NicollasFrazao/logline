import { describe, expect, it } from 'vitest';

import { LEVEL_SEVERITY, LOG_LEVELS, isEnabled, isLevel, type LogLevel } from '../../src/index.js';

const expected: readonly (readonly [LogLevel, number])[] = [
  [
    'trace',
    10,
  ],
  [
    'debug',
    20,
  ],
  [
    'info',
    30,
  ],
  [
    'warn',
    40,
  ],
  [
    'error',
    50,
  ],
  [
    'fatal',
    60,
  ],
];

describe('log levels', () => {
  it.each(expected)('%s has severity %i', (
    level,
    severity,
  ) => {
    expect(LEVEL_SEVERITY[level]).toBe(severity);
  });

  it('lists every level from the least to the most severe', () => {
    expect(LOG_LEVELS).toEqual(expected.map(([level]) => level));
    expect(Object.keys(LEVEL_SEVERITY)).toHaveLength(expected.length);
  });
});

describe('isLevel', () => {
  it.each(expected.map(([level]) => level))('accepts %s', (level) => {
    expect(isLevel(level)).toBe(true);
  });

  it.each([
    undefined,
    null,
    30,
    true,
    {},
    [],
    Symbol('info'),
    () => 'info',
  ])(
    'rejects the non-string %s',
    (value) => {
      expect(isLevel(value)).toBe(false);
    },
  );

  it.each([
    '',
    'INFO',
    'Info',
    'warning',
    'verbose',
    ' info',
    'toString',
    'constructor',
    '__proto__',
  ])(
    'rejects the unknown string %j',
    (value) => {
      expect(isLevel(value)).toBe(false);
    },
  );
});

describe('isEnabled', () => {
  it.each(expected.map(([level]) => level))('passes %s at its own threshold', (level) => {
    expect(isEnabled(
      level,
      level,
    )).toBe(true);
  });

  it('passes a level above the threshold', () => {
    expect(isEnabled(
      'warn',
      'info',
    )).toBe(true);

    expect(isEnabled(
      'fatal',
      'trace',
    )).toBe(true);
  });

  it('blocks a level just below the threshold', () => {
    expect(isEnabled(
      'debug',
      'info',
    )).toBe(false);

    expect(isEnabled(
      'error',
      'fatal',
    )).toBe(false);
  });

  it('agrees with severities for every pair of levels', () => {
    for (const [
      level,
      severity,
    ] of expected) {
      for (const [
        threshold,
        thresholdSeverity,
      ] of expected) {
        expect(isEnabled(
          level,
          threshold,
        )).toBe(severity >= thresholdSeverity);
      }
    }
  });
});
