import type { Clock } from '../application/clock.js';
import type { ContextSource } from '../application/context-source.js';

/** The {@link Clock} that reads the system time, once per record that passes the threshold. */
export const systemClock: Clock = Object.freeze({ now: () => new Date() });

/**
 * The {@link ContextSource} that gives no ambient fields, used until the request context exists.
 *
 * @remarks
 * The `AsyncLocalStorage` request context of phase 3 replaces it.
 */
export const emptyContextSource: ContextSource = Object.freeze({ fields: () => undefined });
