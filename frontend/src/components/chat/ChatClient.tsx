'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import ChatChart, { type ChatChartPayload } from './ChatChart';

type CitationItem = {
  chunk_id: string;
  document: string;
  heading: string;
  text: string;
  score: number;
};

type ChatMessageItem = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  stopped?: boolean;
  sql?: string;
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  rowCount?: number;
  durationMs?: number;
  chart?: ChatChartPayload;
  citations?: CitationItem[];
  logId?: number;
  feedback?: 'up' | 'down';
};

type SseEvent =
  | { type: 'tool'; name: string; arguments: Record<string, unknown>; display: string }
  | { type: 'sql'; sql: string; limit_added: boolean }
  | {
      type: 'results';
      columns: string[];
      rows: Array<Record<string, unknown>>;
      row_count: number;
      duration_ms: number;
    }
  | ({ type: 'chart' } & ChatChartPayload)
  | { type: 'citations'; citations: CitationItem[] }
  | { type: 'log'; log_id: number }
  | { type: 'token'; content: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

function getSuggestedPrompts(
  role: string,
  regionScope: string | null,
  brandScope: string | null,
): string[] {
  if (regionScope && brandScope) {
    return [
      `What is the total net sales for ${brandScope} in ${regionScope}?`,
      `Show monthly net sales for ${brandScope} in ${regionScope}.`,
      `Which distributor in ${regionScope} has the highest ${brandScope} net sales?`,
    ];
  }

  if (regionScope) {
    return [
      `What is the total net sales in the ${regionScope} region?`,
      `Show monthly net sales in ${regionScope} from April to September 2026.`,
      `What were the top 5 SKUs by net sales in ${regionScope}?`,
    ];
  }

  if (brandScope) {
    return [
      `What is the total net sales for ${brandScope}?`,
      `Show net sales by region for ${brandScope}.`,
      `Show monthly net sales for ${brandScope} from April to September 2026.`,
    ];
  }

  if (role === 'admin') {
    return [
      'Which region had the highest net sales in FY 2025-26?',
      'Show monthly net sales for Kesh King from April to September 2026.',
      'What were the top 5 SKUs by net sales in FY 2025-26?',
    ];
  }

  return [
    'Which region had the highest net sales in FY 2025-26?',
    'What is our total net sales across all accessible data?',
    'What were the top 5 SKUs by net sales in FY 2025-26?',
  ];
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? value.toLocaleString('en-IN')
      : value.toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  }
  return String(value);
}

type ChatClientProps = {
  userId: number;
  userName: string;
  role: string;
  regionScope: string | null;
  brandScope: string | null;
};

export default function ChatClient({
  userId,
  userName,
  role,
  regionScope,
  brandScope,
}: ChatClientProps) {
  const suggestedPrompts = getSuggestedPrompts(role, regionScope, brandScope);
  const storageKey = `emami-chat-history:${userId}`;
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [hasLoadedHistory, setHasLoadedHistory] = useState(false);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState('');
  const [activeCitation, setActiveCitation] = useState<CitationItem | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessageItem[];
        if (Array.isArray(parsed)) {
          setMessages(parsed);
        }
      }
    } catch {
    } finally {
      setHasLoadedHistory(true);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!hasLoadedHistory) {
      return;
    }
    try {
      if (messages.length === 0) {
        window.sessionStorage.removeItem(storageKey);
      } else {
        window.sessionStorage.setItem(storageKey, JSON.stringify(messages));
      }
    } catch {}
  }, [hasLoadedHistory, messages, storageKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleStop() {
    abortControllerRef.current?.abort();
  }

  async function handleFeedback(
    messageId: string,
    logId: number,
    feedback: 'up' | 'down',
  ) {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, feedback } : m)),
    );
    try {
      const resp = await fetch('/api/chat/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ log_id: logId, feedback }),
      });
      if (!resp.ok) {
        setError('Unable to save feedback.');
      }
    } catch {
      setError('Unable to save feedback.');
    }
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isStreaming) {
      return;
    }

    setError('');
    setInput('');

    const userMessage: ChatMessageItem = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const assistantId = `assistant-${Date.now()}`;
    const assistantPlaceholder: ChatMessageItem = {
      id: assistantId,
      role: 'assistant',
      content: '',
    };

    const historyPayload = [...messages, userMessage].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMessage, assistantPlaceholder]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages: historyPayload }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = 'Unable to get a response. Please try again.';
        if (response.status === 401) {
          message = 'Your session expired. Please log in again.';
        } else if (response.status === 403) {
          message = 'You do not have permission to use AI Chat.';
        }
        setError(message);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return;
      }

      if (!response.body) {
        setError('Streaming response was empty.');
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const line = rawEvent.split('\n').find((l) => l.startsWith('data: '));
          if (!line) {
            continue;
          }

          let payload: SseEvent;
          try {
            payload = JSON.parse(line.slice(6)) as SseEvent;
          } catch {
            continue;
          }

          if (payload.type === 'token') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + payload.content }
                  : m,
              ),
            );
          } else if (payload.type === 'sql') {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, sql: payload.sql } : m)),
            );
          } else if (payload.type === 'results') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      columns: payload.columns,
                      rows: payload.rows,
                      rowCount: payload.row_count,
                      durationMs: payload.duration_ms,
                    }
                  : m,
              ),
            );
          } else if (payload.type === 'chart') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      chart: {
                        chart_type: payload.chart_type,
                        x_key: payload.x_key,
                        y_key: payload.y_key,
                        data: payload.data,
                      },
                    }
                  : m,
              ),
            );
          } else if (payload.type === 'citations') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, citations: payload.citations } : m,
              ),
            );
          } else if (payload.type === 'log') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, logId: payload.log_id } : m,
              ),
            );
          } else if (payload.type === 'error') {
            setError(payload.message);
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, stopped: true } : m)),
        );
      } else {
        setError('Connection error while streaming response. Please try again.');
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content
              ? { ...m, content: 'Unable to complete response.' }
              : m,
          ),
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  const scopeLabel = [
    regionScope ? `Region: ${regionScope}` : 'All regions',
    brandScope ? `Brand: ${brandScope}` : 'All brands',
  ].join(' · ');

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border) pb-4">
        <div>
          <h1 className="text-2xl font-bold text-(--foreground)">AI Sales Assistant</h1>
          <p className="text-sm text-(--text-secondary)">
            Signed in as {userName} ({scopeLabel})
          </p>
        </div>
        {messages.length > 0 && !isStreaming && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setActiveCitation(null);
              setError('');
            }}
            className="rounded-lg border border-(--border) bg-(--surface) px-3 py-1.5 text-sm font-medium text-(--text-secondary) hover:text-(--foreground)"
          >
            Clear chat
          </button>
        )}
      </header>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <section
            aria-label="Conversation"
            className="flex min-h-105 max-h-[65vh] flex-col gap-4 overflow-y-auto rounded-xl border border-(--border) bg-(--surface) p-5"
          >
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
                <p className="max-w-md text-sm text-(--text-secondary)">
                  Ask questions about secondary sales within your account scope. Answers
                  are grounded in your live sales data.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {suggestedPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-full border border-(--border) bg-(--background) px-3.5 py-1.5 text-xs font-medium text-(--foreground) hover:border-(--primary) hover:text-(--primary)"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex flex-col gap-2 ${
                    message.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <span className="text-xs font-medium text-(--text-secondary)">
                    {message.role === 'user' ? 'You' : 'Assistant'}
                  </span>

                  <div
                    className={`max-w-[92%] whitespace-pre-wrap rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                      message.role === 'user'
                        ? 'bg-(--primary) text-white'
                        : 'border border-(--border) bg-(--background) text-(--foreground)'
                    }`}
                  >
                    {message.content || (isStreaming ? 'Thinking…' : '')}
                    {message.stopped && (
                      <span className="ml-2 text-xs italic text-(--text-secondary)">
                        (stopped)
                      </span>
                    )}
                  </div>

                  {message.role === 'assistant' && message.sql && (
                    <details className="w-full max-w-[92%] rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs">
                      <summary className="cursor-pointer font-medium text-(--text-secondary)">
                        Generated SQL
                        {message.rowCount !== undefined &&
                        message.durationMs !== undefined
                          ? ` · ${message.rowCount} row${message.rowCount === 1 ? '' : 's'} · ${message.durationMs} ms`
                          : ''}
                      </summary>
                      <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-2.5 text-[11px] text-slate-100">
                        <code>{message.sql}</code>
                      </pre>
                    </details>
                  )}

                  {message.role === 'assistant' &&
                    message.columns &&
                    message.rows &&
                    message.rows.length > 0 && (
                      <div className="w-full max-w-[92%] overflow-x-auto rounded-lg border border-(--border) bg-(--surface)">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-(--border) bg-(--background)">
                              {message.columns.map((col) => (
                                <th
                                  key={col}
                                  className="px-3 py-2 font-semibold text-(--text-secondary)"
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {message.rows.map((row, idx) => (
                              <tr
                                key={idx}
                                className="border-b border-(--border) last:border-b-0"
                              >
                                {message.columns?.map((col) => (
                                  <td
                                    key={col}
                                    className="px-3 py-1.5 text-(--foreground)"
                                  >
                                    {formatCellValue(row[col])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                  {message.role === 'assistant' && message.chart && (
                    <div className="w-full max-w-[92%]">
                      <ChatChart chart={message.chart} />
                    </div>
                  )}

                  {message.role === 'assistant' &&
                    message.citations &&
                    message.citations.length > 0 && (
                      <div
                        aria-label="Document citations"
                        className="flex w-full max-w-[92%] flex-wrap items-center gap-1.5"
                      >
                        <span className="text-xs font-medium text-(--text-secondary)">
                          Sources:
                        </span>
                        {message.citations.map((citation) => {
                          const isSelected =
                            activeCitation?.chunk_id === citation.chunk_id &&
                            activeCitation?.document === citation.document;
                          return (
                            <button
                              key={`${citation.chunk_id}-${citation.heading}`}
                              type="button"
                              onClick={() => setActiveCitation(citation)}
                              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                                isSelected
                                  ? 'border-(--primary) bg-(--primary) text-white'
                                  : 'border-(--border) bg-(--surface) text-(--foreground) hover:border-(--primary) hover:text-(--primary)'
                              }`}
                            >
                              [{citation.document}, {citation.heading}]
                            </button>
                          );
                        })}
                      </div>
                    )}

                  {message.role === 'assistant' && message.logId !== undefined && (
                    <div className="flex items-center gap-2 text-xs text-(--text-secondary)">
                      <span>Helpful?</span>
                      <button
                        type="button"
                        aria-label="Thumbs up"
                        onClick={() =>
                          void handleFeedback(message.id, message.logId!, 'up')
                        }
                        className={`rounded border px-2 py-0.5 ${
                          message.feedback === 'up'
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                            : 'border-(--border) hover:border-(--primary)'
                        }`}
                      >
                        👍
                      </button>
                      <button
                        type="button"
                        aria-label="Thumbs down"
                        onClick={() =>
                          void handleFeedback(message.id, message.logId!, 'down')
                        }
                        className={`rounded border px-2 py-0.5 ${
                          message.feedback === 'down'
                            ? 'border-red-600 bg-red-50 text-red-700'
                            : 'border-(--border) hover:border-(--primary)'
                        }`}
                      >
                        👎
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </section>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Ask a question about sales or company policies
            </label>
            <input
              id="chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about sales data, trade policies, schemes, or products..."
              disabled={isStreaming}
              className="flex-1 rounded-lg border border-(--border) bg-(--surface) px-4 py-2.5 text-sm text-(--foreground) outline-none focus:border-(--primary) disabled:opacity-60"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="rounded-lg border border-red-300 bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="rounded-lg bg-(--primary) px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Send
              </button>
            )}
          </form>
        </div>

        {activeCitation && (
          <aside
            aria-label="Citation source passage"
            className="w-full rounded-xl border border-(--border) bg-(--surface) p-4 lg:w-96 lg:shrink-0"
          >
            <div className="flex items-start justify-between gap-2 border-b border-(--border) pb-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-(--primary)">
                  Source Passage
                </p>
                <h2 className="truncate text-sm font-semibold text-(--foreground)">
                  {activeCitation.document}
                </h2>
                <p className="text-xs text-(--text-secondary)">
                  Section: {activeCitation.heading} · Score:{' '}
                  {activeCitation.score.toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close citation panel"
                onClick={() => setActiveCitation(null)}
                className="rounded border border-(--border) px-2 py-0.5 text-xs text-(--text-secondary) hover:text-(--foreground)"
              >
                ✕
              </button>
            </div>
            <div className="mt-3 max-h-[55vh] overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-(--foreground)">
              {activeCitation.text}
            </div>
          </aside>
        )}
      </div>
    </main>
  );
}
