/**
 * Port that gives the logger the ambient fields of the work in progress, such as the request
 * context, to add to every record written during it.
 */
export interface ContextSource {
  /**
   * Gives the fields of the current context, or `undefined` outside of one; called once per record
   * that passes the threshold, never for one that does not.
   *
   * @remarks
   * The fields are serialized and redacted like the call's; a call field or a binding with the same
   * key wins over them.
   *
   * Must not throw: the logger calls it on the caller's stack and does not contain what it throws.
   */
  readonly fields: () => Readonly<Record<string, unknown>> | undefined;
}
