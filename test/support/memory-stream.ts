import { Writable } from 'node:stream';

/** Writable stream that keeps every chunk written to it, and counts the `write` calls. */
export class MemoryStream extends Writable {
  readonly chunks: string[] = [];

  writeCalls = 0;

  /** The text written so far. */
  get text(): string {
    return this.chunks.join('');
  }

  /** The complete lines written so far, without their line breaks. */
  get lines(): string[] {
    return this.text.split('\n').filter((line) => line !== '');
  }

  /** Counts the call, then hands the chunk to the stream. */
  override write(
    chunk: unknown,
    ...rest: unknown[]
  ): boolean {
    this.writeCalls += 1;

    return (super.write as (chunk: unknown, ...rest: unknown[]) => boolean)(
      chunk,
      ...rest,
    );
  }

  /** Keeps the chunk. */
  override _write(
    chunk: Buffer | string,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.chunks.push(chunk.toString());
    callback();
  }
}
