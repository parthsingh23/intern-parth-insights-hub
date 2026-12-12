'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

type ChatMessageItem = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolsUsed?: string[];
  stopped?: boolean;
};

type SseEvent =
  | { type: 'tool'; name: string; arguments: Record<string, unknown>; display: string }
  | { type: 'token'; content: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

const EXAMPLE_PROMPTS = [
  'What is the total net sales in the West region?',
  'What are my total net sales for Navratna?',
  'Show total net sales across my accessible regions.',
];

type ChatClientProps = {
  userId: number;
  userName: string;
  regionScope: string | null;
  brandScope: string | null;
};

export default function ChatClient({
  userId,
  userName,
  regionScope,
  brandScope,
}: ChatClientProps) {
  const storageKey = `emami-chat-history:${userId}`;
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [hasLoadedHistory, setHasLoadedHistory] = useState(false);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState('');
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
      // Ignore corrupt or unavailable sessionStorage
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
    } catch {
      // Ignore storage quota or availability errors
    }
  }, [hasLoadedHistory, messages, storageKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleStop() {
    abortControllerRef.current?.abort();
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
      toolsUsed: [],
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

          if (payload.type === 'tool') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolsUsed: [...(m.toolsUsed ?? []), payload.display],
                    }
                  : m,
              ),
            );
          } else if (payload.type === 'token') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + payload.content }
                  : m,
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
    <main className="mx-auto flex max-w-4xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">
            AI Sales Assistant
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Signed in as {userName} ({scopeLabel})
          </p>
        </div>
        {messages.length > 0 && !isStreaming && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setError('');
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--foreground)]"
          >
            Clear chat
          </button>
        )}
      </header>

      <section
        aria-label="Conversation"
        className="flex min-h-[420px] max-h-[60vh] flex-col gap-4 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <p className="max-w-md text-sm text-[var(--text-secondary)]">
              Ask questions about secondary sales within your account scope. Answers use
              live sales data via the <code>get_total_sales</code> tool.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-full border border-[var(--border)] bg-[var(--background)] px-3.5 py-1.5 text-xs font-medium text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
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
              className={`flex flex-col gap-1.5 ${
                message.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {message.role === 'user' ? 'You' : 'Assistant'}
              </span>

              {message.toolsUsed && message.toolsUsed.length > 0 && (
                <div className="flex flex-col gap-1">
                  {message.toolsUsed.map((toolLine, index) => (
                    <div
                      key={`${message.id}-tool-${index}`}
                      className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs text-blue-800"
                    >
                      {toolLine}
                    </div>
                  ))}
                </div>
              )}

              <div
                className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                  message.role === 'user'
                    ? 'bg-[var(--primary)] text-white'
                    : 'border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                }`}
              >
                {message.content || (isStreaming ? 'Thinking…' : '')}
                {message.stopped && (
                  <span className="ml-2 text-xs italic text-[var(--text-secondary)]">
                    (stopped)
                  </span>
                )}
              </div>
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
          Ask a question about sales
        </label>
        <input
          id="chat-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about net sales by region, brand, or date..."
          disabled={isStreaming}
          className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-[var(--primary)] disabled:opacity-60"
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
            className="rounded-lg bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send
          </button>
        )}
      </form>
    </main>
  );
}
