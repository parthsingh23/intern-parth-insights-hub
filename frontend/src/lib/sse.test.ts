import { describe, expect, it } from 'vitest';
import { parseSseJson, SseParser } from './sse';

describe('SseParser', () => {
  it('parses multiple events in a single chunk', () => {
    const parser = new SseParser();
    const events = parser.feed(
      'data: {"type":"token","content":"Hello "}\n\ndata: {"type":"done"}\n\n',
    );
    expect(events).toEqual(['{"type":"token","content":"Hello "}', '{"type":"done"}']);
    expect(parser.flush()).toEqual([]);
  });

  it('buffers incomplete events across arbitrary chunk boundaries', () => {
    const parser = new SseParser();
    expect(parser.feed('data: {"type":"tok')).toEqual([]);
    expect(parser.feed('en","content":"hi"}\n')).toEqual([]);
    expect(parser.feed('\n')).toEqual(['{"type":"token","content":"hi"}']);
  });

  it('handles CRLF line endings including splits between CR and LF', () => {
    const parser = new SseParser();
    expect(parser.feed('data: {"type":"token","content":"a"}\r')).toEqual([]);
    expect(parser.feed('\n\r\n')).toEqual(['{"type":"token","content":"a"}']);
  });

  it('supports data lines without space after colon and multi-line data fields', () => {
    const parser = new SseParser();
    const events = parser.feed('data:{"a":1}\n\ndata: line1\ndata: line2\n\n');
    expect(events).toEqual(['{"a":1}', 'line1\nline2']);
  });

  it('ignores comment and heartbeat lines', () => {
    const parser = new SseParser();
    const events = parser.feed(': keep-alive\n\ndata: {"type":"done"}\n\n');
    expect(events).toEqual(['{"type":"done"}']);
  });

  it('flushes final buffered event when stream closes without trailing blank line', () => {
    const parser = new SseParser();
    expect(parser.feed('data: {"type":"done"}')).toEqual([]);
    expect(parser.flush()).toEqual(['{"type":"done"}']);
  });

  it('reports malformed JSON and non-object payloads cleanly', () => {
    expect(parseSseJson('{bad json')).toMatchObject({ ok: false });
    expect(parseSseJson('"just a string"')).toMatchObject({ ok: false });
    expect(parseSseJson('{"type":"done"}')).toEqual({
      ok: true,
      value: { type: 'done' },
    });
  });
});
