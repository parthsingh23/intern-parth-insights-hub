import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('ChatClient citations', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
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

    vi.unstubAllGlobals();
  });
});
