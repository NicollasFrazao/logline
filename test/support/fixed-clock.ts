import type { Clock } from '../../src/application/clock.js';

/** Clock that stays at one instant until a test moves it. */
export class FixedClock implements Clock {
  #instant: Date;

  /** Starts the clock at `isoTime`. */
  constructor(isoTime = '2026-12-16T12:00:00.000Z') {
    this.#instant = new Date(isoTime);
  }

  /** Gives a copy of the current instant. */
  readonly now = (): Date => new Date(this.#instant.getTime());

  /** Moves the clock forward by `milliseconds`. */
  advance(milliseconds: number): void {
    this.#instant = new Date(this.#instant.getTime() + milliseconds);
  }
}
