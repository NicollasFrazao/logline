/**
 * Port that tells the logger the current time, so that neither the domain nor the application reads
 * the system clock.
 */
export interface Clock {
  /**
   * Gives the current instant; called once per record that passes the threshold, never for one
   * that does not.
   */
  readonly now: () => Date;
}
