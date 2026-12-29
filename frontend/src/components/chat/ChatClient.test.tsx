import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChatClient from './ChatClient';

function createSseStream(
  events: Array<Record<string, unknown>>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const payload = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

describe('ChatClient reliability and citations', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders clickable citation chips and opens source passage side panel', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        createSseStream([
          {
            type: 'citations',
            citations: [
              {
                chunk_id: 'ret::000',
                document: 'returns_and_claims_policy.md',
                heading: 'Damage in transit',
                text: 'Goods damaged in transit must be reported within 7 calendar days of delivery.',
                score: 0.87,
              },
            ],
          },
          {
            type: 'token',
            content:
              'Report within 7 calendar days [returns_and_claims_policy.md, Damage in transit].',
          },
          { type: 'done' },
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ChatClient
        userId={1}
        userName="Test Admin"
        role="admin"
        regionScope={null}
        brandScope={null}
      />,
    );

    const input = screen.getByLabelText(/Ask a question/i);
    fireEvent.change(input, { target: { value: 'What is the damage claim window?' } });
    fireEvent.submit(input.closest('form')!);

    const chip = await screen.findByRole('button', {
      name: '[returns_and_claims_policy.md, Damage in transit]',
    });
    expect(chip).toBeInTheDocument();

    fireEvent.click(chip);

    await waitFor(() => {
      expect(screen.getByLabelText('Citation source passage')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Goods damaged in transit must be reported within 7 calendar days of delivery.',
        ),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Close citation panel' }));
    expect(screen.queryByLabelText('Citation source passage')).not.toBeInTheDocument();
  });

  it('aborts active stream on Stop and omits stopped assistant turn from next request history', async () => {
    const sentPayloads: Array<{ messages: Array<{ role: string; content: string }> }> =
      [];

    const fetchMock = vi
      .fn()
      .mockImplementationOnce((_url: string, init?: RequestInit) => {
        if (init?.body) {
          sentPayloads.push(JSON.parse(String(init.body)));
        }
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      })
      .mockImplementationOnce((_url: string, init?: RequestInit) => {
        if (init?.body) {
          sentPayloads.push(JSON.parse(String(init.body)));
        }
        return Promise.resolve(
          new Response(
            createSseStream([
              { type: 'token', content: 'North led sales.' },
              { type: 'done' },
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        );
      });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ChatClient
        userId={1}
        userName="Test Admin"
        role="admin"
        regionScope={null}
        brandScope={null}
      />,
    );

    const input = screen.getByLabelText(/Ask a question/i);
    fireEvent.change(input, { target: { value: 'First question' } });
    fireEvent.submit(input.closest('form')!);

    const stopBtn = await screen.findByRole('button', { name: 'Stop' });
    fireEvent.click(stopBtn);

    expect(
      await screen.findByText(/Response stopped before any text was received/i),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Send' })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Second question' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByText('North led sales.')).toBeInTheDocument();
    expect(sentPayloads).toHaveLength(2);
    // The stopped/incomplete user+assistant pair MUST NOT bleed into the next request history.
    expect(sentPayloads[1].messages).toEqual([
      { role: 'user', content: 'Second question' },
    ]);
  });

  it('marks stream incomplete when EOF arrives without a done event and supports Retry', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(createSseStream([{ type: 'token', content: 'Partial...' }]), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          createSseStream([
            { type: 'token', content: 'Complete answer.' },
            { type: 'done' },
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ChatClient
        userId={1}
        userName="Test Admin"
        role="admin"
        regionScope={null}
        brandScope={null}
      />,
    );

    const input = screen.getByLabelText(/Ask a question/i);
    fireEvent.change(input, { target: { value: 'Total sales?' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByText('Incomplete')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/ended unexpectedly/i);

    const retryBtn = screen.getByRole('button', { name: 'Retry question' });
    fireEvent.click(retryBtn);

    expect(await screen.findByText('Complete answer.')).toBeInTheDocument();
    expect(screen.queryByText('Incomplete')).not.toBeInTheDocument();
    expect(screen.getAllByText('Total sales?')).toHaveLength(1);
  });

  it('handles HTTP 500 cleanly without leaving the UI stuck streaming', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Server error' } }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ChatClient
        userId={1}
        userName="Test Admin"
        role="admin"
        regionScope={null}
        brandScope={null}
      />,
    );

    const input = screen.getByLabelText(/Ask a question/i);
    fireEvent.change(input, { target: { value: 'Test 500' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /temporarily unavailable/i,
    );
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
  });

  it('handles malformed SSE JSON and explicit error events gracefully', async () => {
    const encoder = new TextEncoder();
    const rawStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {not-valid-json\n\n' +
              'data: {"type":"error","message":"Tool limit reached."}\n\n',
          ),
        );
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(rawStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      ),
    );

    render(
      <ChatClient
        userId={1}
        userName="Test Admin"
        role="admin"
        regionScope={null}
        brandScope={null}
      />,
    );

    const input = screen.getByLabelText(/Ask a question/i);
    fireEvent.change(input, { target: { value: 'Malformed SSE test' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent('Tool limit reached.');
    expect(screen.getByRole('button', { name: 'Retry question' })).toBeInTheDocument();
  });

  it('shows Retry only on the latest assistant message and toggles citation chip closed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(createSseStream([{ type: 'token', content: 'Cut off' }]), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          createSseStream([
            {
              type: 'citations',
              citations: [
                {
                  chunk_id: 'c1',
                  document: 'policy.md',
                  heading: 'Rules',
                  text: 'Rule passage.',
                  score: 0.9,
                },
              ],
            },
            { type: 'token', content: 'Second answer.' },
            { type: 'done' },
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ChatClient
        userId={1}
        userName="Test Admin"
        role="admin"
        regionScope={null}
        brandScope={null}
      />,
    );

    const input = screen.getByLabelText(/Ask a question/i);
    fireEvent.change(input, { target: { value: 'First question' } });
    fireEvent.submit(input.closest('form')!);
    expect(
      await screen.findByRole('button', { name: 'Retry question' }),
    ).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Second question' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByText('Second answer.')).toBeInTheDocument();

    // Retry must NOT remain on the earlier stopped turn (would silently delete Second question).
    expect(
      screen.queryByRole('button', { name: 'Retry question' }),
    ).not.toBeInTheDocument();

    // Clicking the same citation chip twice toggles the side panel closed.
    const chip = screen.getByRole('button', { name: '[policy.md, Rules]' });
    fireEvent.click(chip);
    expect(screen.getByLabelText('Citation source passage')).toBeInTheDocument();
    fireEvent.click(chip);
    expect(screen.queryByLabelText('Citation source passage')).not.toBeInTheDocument();
  });

  it('trims oldest conversation history to stay within the 12,000-character backend limit', async () => {
    const sentPayloads: Array<{ messages: Array<{ role: string; content: string }> }> =
      [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
        if (init?.body) {
          sentPayloads.push(JSON.parse(String(init.body)));
        }
        return Promise.resolve(
          new Response(
            createSseStream([
              { type: 'token', content: 'A'.repeat(3500) },
              { type: 'done' },
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        );
      }),
    );

    render(
      <ChatClient
        userId={1}
        userName="Test Admin"
        role="admin"
        regionScope={null}
        brandScope={null}
      />,
    );

    const input = screen.getByLabelText(/Ask a question/i);
    for (let i = 1; i <= 5; i += 1) {
      fireEvent.change(input, { target: { value: `Q${i}` } });
      fireEvent.submit(input.closest('form')!);
      await waitFor(() => expect(sentPayloads).toHaveLength(i));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument(),
      );
    }

    const lastPayload = sentPayloads[sentPayloads.length - 1];
    const totalChars = lastPayload.messages.reduce(
      (sum, m) => sum + m.content.length,
      0,
    );
    expect(totalChars).toBeLessThanOrEqual(12000);
    expect(lastPayload.messages[lastPayload.messages.length - 1]).toEqual({
      role: 'user',
      content: 'Q5',
    });
  });
});
