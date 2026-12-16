import { describe, expect, it } from 'vitest';

import type { Transport } from '../../src/application/transport.js';
import { isLevel } from '../../src/domain/level.js';
import { NO_BINDINGS, createLogRecord } from '../../src/domain/log-record.js';

/**
 * Runs the behaviours every `Transport` must have against the transports `create` builds, one per
 * test.
 */
export function describeTransportContract(
  name: string,
  create: () => Transport,
): void {
  describe(`${name} honours the Transport contract`, () => {
    const record = createLogRecord({
      time: '2026-12-16T12:00:00.000Z',
      level: 'info',
      message: 'contract',
      bindings: NO_BINDINGS,
      fields: { requestId: 'r-1' },
    });

    it('declares a valid threshold', () => {
      const transport = create();

      expect(isLevel(transport.level)).toBe(true);
    });

    it('takes a record without throwing', () => {
      const transport = create();

      expect(() => {
        transport.write(record);
      }).not.toThrow();
    });

    it('takes the same record twice without throwing', () => {
      const transport = create();
      transport.write(record);

      expect(() => {
        transport.write(record);
      }).not.toThrow();
    });

    it('resolves its flush, when it has one', async () => {
      const transport = create();
      transport.write(record);

      await expect(Promise.resolve(transport.flush?.())).resolves.toBeUndefined();
    });

    it('resolves its close, when it has one', async () => {
      const transport = create();
      transport.write(record);

      await expect(Promise.resolve(transport.close?.())).resolves.toBeUndefined();
    });
  });
}
