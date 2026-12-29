/**
 * Incremental Server-Sent Events (SSE) parser for streaming fetch responses.
 *
 * Handles:
 * - LF (\n), CRLF (\r\n), and CR (\r) line endings
 * - Events split arbitrarily across chunk boundaries
 * - Multiple events arriving in a single chunk
 * - Multiple `data:` lines within one event (joined with `\n` per SSE spec)
 * - Optional space after the `data:` colon
 * - Comment / heartbeat lines starting with `:`
 * - Final buffered event flushing at stream EOF
 */
export class SseParser {
  private buffer = '';

  /**
   * Feed a decoded text chunk and return all complete `data` payloads parsed so far.
   */
  feed(chunk: string): string[] {
    if (!chunk) {
      return [];
    }

    this.buffer += chunk;
    // Normalize CRLF and lone CR to LF for consistent framing.
    // If the chunk ends with `\r`, hold it until the next chunk so `\r\n` isn't split into two newlines.
    let trailingCr = false;
    if (this.buffer.endsWith('\r')) {
      trailingCr = true;
      this.buffer = this.buffer.slice(0, -1);
    }

    const normalized = this.buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const blocks = normalized.split('\n\n');
    this.buffer = (blocks.pop() ?? '') + (trailingCr ? '\r' : '');

    const payloads: string[] = [];
    for (const block of blocks) {
      const payload = SseParser.extractData(block);
      if (payload !== null) {
        payloads.push(payload);
      }
    }

    return payloads;
  }

  /**
   * Flush any remaining buffered event when the stream ends without a trailing blank line.
   */
  flush(): string[] {
    const remaining = this.buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    this.buffer = '';

    if (!remaining.trim()) {
      return [];
    }

    const payload = SseParser.extractData(remaining);
    return payload !== null ? [payload] : [];
  }

  private static extractData(block: string): string | null {
    const lines = block.split('\n');
    const dataLines: string[] = [];

    for (const line of lines) {
      if (!line || line.startsWith(':')) {
        continue;
      }

      if (line.startsWith('data:')) {
        const value = line.slice(5);
        dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
      }
    }

    if (dataLines.length === 0) {
      return null;
    }

    return dataLines.join('\n');
  }
}

export type ParsedSseEventResult<T> =
  { ok: true; value: T } | { ok: false; raw: string; error: unknown };

export function parseSseJson<T>(raw: string): ParsedSseEventResult<T> {
  try {
    const value = JSON.parse(raw) as T;
    if (value === null || typeof value !== 'object') {
      return { ok: false, raw, error: new Error('SSE payload must be a JSON object') };
    }
    return { ok: true, value };
  } catch (error) {
    return { ok: false, raw, error };
  }
}
