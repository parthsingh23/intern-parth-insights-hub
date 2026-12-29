'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import ChatChart, { type ChatChartPayload } from './ChatChart';
import { parseSseJson, SseParser } from '../../lib/sse';

type CitationItem = {
  chunk_id: string;
  document: string;
  heading: string;
  text: string;
  score: number;
};

type ToolStatus = {
  name: string;
  display: string;
};

type MessageStatus = 'streaming' | 'completed' | 'stopped' | 'error' | 'incomplete';

type ChatMessageItem = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: MessageStatus;
  stopped?: boolean;
  errorMessage?: string;
  toolHistory?: ToolStatus[];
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

const MAX_PERSISTED_MESSAGES = 40;
const MAX_HISTORY_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 4000;
const MAX_TOTAL_HISTORY_CHARS = 12000;

let fallbackIdCounter = 0;

function createMessageId(prefix: 'user' | 'assistant'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  fallbackIdCounter += 1;
  return `${prefix}-${Date.now()}-${fallbackIdCounter}`;
}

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
      'What is the claim reporting window for goods damaged in transit?',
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

/**
 * Build backend-safe conversation history:
 * - Drops stopped, failed, incomplete, or empty assistant messages so interrupted
 *   turns never trigger Pydantic 422 errors or pollute model context.
 * - Drops orphaned leading assistant messages if any exist.
 */
function buildHistoryPayload(
  sourceMessages: ChatMessageItem[],
  nextUserMessage: ChatMessageItem,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const valid: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  for (let i = 0; i < sourceMessages.length; i += 1) {
    const msg = sourceMessages[i];
    const trimmed = msg.content.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!trimmed) {
      continue;
    }

    // Skip an unanswered user turn whose paired assistant turn was stopped/failed/incomplete
    // so an unrelated failed question does not bleed into the next request.
    if (msg.role === 'user') {
      const next = sourceMessages[i + 1];
      if (
        next &&
        next.role === 'assistant' &&
        (next.stopped ||
          next.status === 'stopped' ||
          next.status === 'error' ||
          next.status === 'incomplete' ||
          next.status === 'streaming' ||
          !next.content.trim())
      ) {
        i += 1;
        continue;
      }
      valid.push({ role: 'user', content: trimmed });
      continue;
    }

    if (
      msg.stopped ||
      msg.status === 'stopped' ||
      msg.status === 'error' ||
      msg.status === 'incomplete' ||
      msg.status === 'streaming' ||
      valid.length === 0
    ) {
      continue;
    }
    valid.push({ role: 'assistant', content: trimmed });
  }

  const latestUser = {
    role: 'user' as const,
    content: nextUserMessage.content.trim().slice(0, MAX_MESSAGE_CHARS),
  };

  // Trim oldest messages to respect both backend message count (20) and total char (12,000) limits.
  const combined = [...valid, latestUser].slice(-MAX_HISTORY_MESSAGES);
  let totalChars = combined.reduce((sum, m) => sum + m.content.length, 0);
  while (combined.length > 1 && totalChars > MAX_TOTAL_HISTORY_CHARS) {
    const removed = combined.shift();
    if (removed) {
      totalChars -= removed.content.length;
    }
  }
  while (combined.length > 1 && combined[0].role === 'assistant') {
    combined.shift();
  }

  return combined;
}

function getToolSummaryLabel(toolHistory: ToolStatus[] | undefined): string | null {
  if (!toolHistory || toolHistory.length === 0) {
    return null;
  }
  const names = new Set(toolHistory.map((t) => t.name));
  const usedSql = names.has('run_sql') || names.has('get_total_sales');
  const usedDocs = names.has('search_docs');
  if (usedSql && usedDocs) {
    return 'Combined sales database & policy documents';
  }
  if (usedSql) {
    return 'Queried sales database';
  }
  if (usedDocs) {
    return 'Retrieved policy documents';
  }
  return toolHistory[toolHistory.length - 1]?.display ?? null;
}

function sanitizeLoadedHistory(raw: unknown): ChatMessageItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const cleaned: ChatMessageItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const candidate = item as ChatMessageItem;
    if (
      (candidate.role !== 'user' && candidate.role !== 'assistant') ||
      typeof candidate.content !== 'string'
    ) {
      continue;
    }
    if (candidate.role === 'assistant' && !candidate.content.trim()) {
      continue;
    }
    cleaned.push({
      ...candidate,
      id:
        typeof candidate.id === 'string' && candidate.id
          ? candidate.id
          : createMessageId(candidate.role),
      status:
        candidate.status === 'streaming'
          ? 'incomplete'
          : (candidate.status ?? (candidate.stopped ? 'stopped' : 'completed')),
    });
  }
  return cleaned.slice(-MAX_PERSISTED_MESSAGES);
}

function getHttpErrorMessage(status: number, fallbackText: string): string {
  if (status === 401) {
    return 'Your session expired. Please log in again.';
  }
  if (status === 403) {
    return 'You do not have permission to use AI Chat.';
  }
  if (status === 413) {
    return 'Conversation history is too large. Please clear the chat and try again.';
  }
  if (status === 422) {
    return 'Your request could not be validated. Please shorten your message or clear chat history.';
  }
  if (status >= 500) {
    return 'The AI assistant service is temporarily unavailable. Please try again.';
  }
  try {
    const parsed = JSON.parse(fallbackText) as {
      error?: { message?: string };
      message?: string;
    };
    const msg = parsed?.error?.message ?? parsed?.message;
    if (typeof msg === 'string' && msg.trim()) {
      return msg.trim();
    }
  } catch {
    // Ignore non-JSON error body
  }
  return 'Unable to get a response. Please try again.';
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
  const [activeStatusText, setActiveStatusText] = useState('');
  const [error, setError] = useState('');
  const [activeCitation, setActiveCitation] = useState<CitationItem | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const isStreamingRef = useRef(false);
  const activeRequestIdRef = useRef(0);
  const feedbackSeqRef = useRef<Map<string, number>>(new Map());
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        setMessages(sanitizeLoadedHistory(parsed));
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
        const toSave = messages.slice(-MAX_PERSISTED_MESSAGES);
        window.sessionStorage.setItem(storageKey, JSON.stringify(toSave));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [hasLoadedHistory, messages, storageKey]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) {
      const distanceFromBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      if (distanceFromBottom > 120) {
        return;
      }
    }
    messagesEndRef.current?.scrollIntoView({
      behavior: isStreaming ? 'auto' : 'smooth',
    });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      activeRequestIdRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      isStreamingRef.current = false;
    };
  }, []);

  function handleStop() {
    abortControllerRef.current?.abort();
  }

  function handleClearChat() {
    activeRequestIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    isStreamingRef.current = false;
    setIsStreaming(false);
    setActiveStatusText('');
    setMessages([]);
    setActiveCitation(null);
    setError('');
  }

  async function handleFeedback(
    messageId: string,
    logId: number,
    feedback: 'up' | 'down',
  ) {
    const previousFeedback = messages.find((m) => m.id === messageId)?.feedback;
    const nextSeq = (feedbackSeqRef.current.get(messageId) ?? 0) + 1;
    feedbackSeqRef.current.set(messageId, nextSeq);

    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, feedback } : m)),
    );
    try {
      const resp = await fetch('/api/chat/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ log_id: logId, feedback }),
      });
      if (feedbackSeqRef.current.get(messageId) !== nextSeq) {
        return;
      }
      if (!resp.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId ? { ...m, feedback: previousFeedback } : m,
          ),
        );
        setError('Unable to save feedback.');
      }
    } catch {
      if (feedbackSeqRef.current.get(messageId) !== nextSeq) {
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, feedback: previousFeedback } : m,
        ),
      );
      setError('Unable to save feedback.');
    }
  }

  async function sendMessage(text: string, options?: { retryUserMessageId?: string }) {
    const trimmed = text.trim();
    if (!trimmed || isStreamingRef.current) {
      return;
    }

    setError('');
    if (!options?.retryUserMessageId) {
      setInput('');
    }

    let baseMessages = messages;
    let userMessage: ChatMessageItem;

    if (options?.retryUserMessageId) {
      setActiveCitation(null);
      const userIdx = messages.findIndex(
        (m) => m.id === options.retryUserMessageId && m.role === 'user',
      );
      if (userIdx >= 0) {
        baseMessages = messages.slice(0, userIdx);
        userMessage = messages[userIdx];
      } else {
        userMessage = {
          id: createMessageId('user'),
          role: 'user',
          content: trimmed,
        };
      }
    } else {
      userMessage = {
        id: createMessageId('user'),
        role: 'user',
        content: trimmed,
      };
    }

    const assistantId = createMessageId('assistant');
    const assistantPlaceholder: ChatMessageItem = {
      id: assistantId,
      role: 'assistant',
      content: '',
      status: 'streaming',
      toolHistory: [],
    };

    const historyPayload = buildHistoryPayload(baseMessages, userMessage);

    setMessages([...baseMessages, userMessage, assistantPlaceholder]);
    setIsStreaming(true);
    setActiveStatusText('Preparing response…');
    isStreamingRef.current = true;

    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const isCurrentRequest = () => activeRequestIdRef.current === requestId;

    let receivedTerminalEvent = false;
    let streamErrored = false;

    const applyEvent = (payload: SseEvent) => {
      if (!isCurrentRequest()) {
        return;
      }

      if (payload.type === 'tool') {
        setActiveStatusText(payload.display || `Using ${payload.name}…`);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  toolHistory: [
                    ...(m.toolHistory ?? []),
                    { name: payload.name, display: payload.display },
                  ],
                }
              : m,
          ),
        );
      } else if (payload.type === 'token') {
        setActiveStatusText('Writing response…');
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: m.content + payload.content } : m,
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
          prev.map((m) => (m.id === assistantId ? { ...m, logId: payload.log_id } : m)),
        );
      } else if (payload.type === 'done') {
        receivedTerminalEvent = true;
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, status: 'completed' } : m)),
        );
      } else if (payload.type === 'error') {
        receivedTerminalEvent = true;
        streamErrored = true;
        setError(payload.message);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  status: 'error',
                  errorMessage: payload.message,
                }
              : m,
          ),
        );
      }
    };

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages: historyPayload }),
        signal: controller.signal,
      });

      if (!isCurrentRequest()) {
        return;
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const message = getHttpErrorMessage(response.status, bodyText);
        setError(message);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, status: 'error', errorMessage: message } : m,
          ),
        );
        return;
      }

      if (!response.body) {
        const message = 'Streaming response was empty.';
        setError(message);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, status: 'error', errorMessage: message } : m,
          ),
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const parser = new SseParser();

      while (true) {
        const { value, done } = await reader.read();
        if (!isCurrentRequest()) {
          await reader.cancel().catch(() => {});
          return;
        }
        if (done) {
          break;
        }

        const rawEvents = parser.feed(decoder.decode(value, { stream: true }));
        for (const rawData of rawEvents) {
          const parsed = parseSseJson<SseEvent>(rawData);
          if (parsed.ok) {
            applyEvent(parsed.value);
          }
        }
      }

      const trailingChunk = decoder.decode();
      const finalEvents = [...parser.feed(trailingChunk), ...parser.flush()];
      for (const rawData of finalEvents) {
        const parsed = parseSseJson<SseEvent>(rawData);
        if (parsed.ok) {
          applyEvent(parsed.value);
        }
      }

      if (!receivedTerminalEvent && !streamErrored && isCurrentRequest()) {
        const incompleteMsg =
          'The response stream ended unexpectedly before finishing. You can retry this question.';
        setError(incompleteMsg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  status: 'incomplete',
                  errorMessage: incompleteMsg,
                }
              : m,
          ),
        );
      }
    } catch (err) {
      if (!isCurrentRequest()) {
        return;
      }
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError') ||
        (typeof err === 'object' &&
          err !== null &&
          'name' in err &&
          err.name === 'AbortError')
      ) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, stopped: true, status: 'stopped' } : m,
          ),
        );
      } else {
        const message = 'Connection error while streaming response. Please try again.';
        setError(message);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  status: 'error',
                  errorMessage: message,
                }
              : m,
          ),
        );
      }
    } finally {
      if (isCurrentRequest()) {
        abortControllerRef.current = null;
        isStreamingRef.current = false;
        setIsStreaming(false);
        setActiveStatusText('');
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!isStreamingRef.current && input.trim()) {
        void sendMessage(input);
      }
    }
  }

  const scopeLabel = [
    regionScope ? `Region: ${regionScope}` : 'All regions',
    brandScope ? `Brand: ${brandScope}` : 'All brands',
  ].join(' · ');

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
            Analyst Workspace
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold tracking-tight text-[var(--primary)]">
            AI Sales Assistant
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Signed in as {userName} ({scopeLabel})
          </p>
        </div>

        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="cursor-pointer rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]"
            >
              Clear chat
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <section
            ref={scrollContainerRef}
            aria-label="Conversation"
            className="flex min-h-105 max-h-[64vh] flex-col gap-5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"
          >
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-5 py-8 text-center">
                <div className="max-w-lg">
                  <h2 className="font-editorial text-2xl font-medium text-[var(--primary)]">
                    Ask a sales or policy question
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Queries are automatically scoped to your permissions. Numerical
                    answers run read-only SQL against PostgreSQL; policy and product
                    answers cite retrieved source passages.
                  </p>
                </div>

                <div className="grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {suggestedPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-left text-xs leading-snug font-medium text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message, idx) => {
                const isUser = message.role === 'user';
                const toolSummary = getToolSummaryLabel(message.toolHistory);
                const prevUserMsg =
                  !isUser && idx > 0 && messages[idx - 1]?.role === 'user'
                    ? messages[idx - 1]
                    : null;
                const isLatestMessage = idx === messages.length - 1;
                const canRetry =
                  !isUser &&
                  !isStreaming &&
                  isLatestMessage &&
                  prevUserMsg !== null &&
                  (message.stopped ||
                    message.status === 'stopped' ||
                    message.status === 'error' ||
                    message.status === 'incomplete');

                return (
                  <div
                    key={message.id}
                    className={`flex flex-col gap-2 ${
                      isUser ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--text-secondary)]">
                      <span className="tracking-wide uppercase">
                        {isUser ? 'You' : 'Assistant'}
                      </span>
                      {!isUser && toolSummary && (
                        <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--primary)]">
                          {toolSummary}
                        </span>
                      )}
                      {!isUser &&
                        message.status === 'streaming' &&
                        activeStatusText && (
                          <span
                            aria-live="polite"
                            className="rounded border border-[var(--border)] bg-[var(--gold-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--warning)]"
                          >
                            {activeStatusText}
                          </span>
                        )}
                    </div>

                    <div
                      className={`max-w-[92%] whitespace-pre-wrap rounded-lg px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-[var(--primary)] text-[#faf8f3]'
                          : 'border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)]'
                      }`}
                    >
                      {message.content ? (
                        message.content
                      ) : message.status === 'streaming' && isStreaming ? (
                        <span className="text-[var(--text-secondary)]">Thinking…</span>
                      ) : message.errorMessage ? (
                        <span role="alert" className="text-[var(--negative)]">
                          {message.errorMessage}
                        </span>
                      ) : message.stopped ? (
                        <span className="text-[var(--text-secondary)] italic">
                          Response stopped before any text was received.
                        </span>
                      ) : (
                        <span className="text-[var(--text-secondary)] italic">
                          No response received.
                        </span>
                      )}

                      {message.stopped && message.content && (
                        <span className="ml-2 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] uppercase">
                          Stopped
                        </span>
                      )}
                      {message.status === 'incomplete' && message.content && (
                        <span className="ml-2 rounded border border-[#e3d2ab] bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)] uppercase">
                          Incomplete
                        </span>
                      )}
                    </div>

                    {canRetry && prevUserMsg && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void sendMessage(prevUserMsg.content, {
                              retryUserMessageId: prevUserMsg.id,
                            })
                          }
                          className="cursor-pointer rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]"
                        >
                          Retry question
                        </button>
                      </div>
                    )}

                    {!isUser && message.sql && (
                      <details className="w-full max-w-[92%] rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs">
                        <summary className="cursor-pointer font-medium text-[var(--text-secondary)] hover:text-[var(--primary)]">
                          Generated SQL
                          {message.rowCount !== undefined &&
                          message.durationMs !== undefined
                            ? ` · ${message.rowCount} row${message.rowCount === 1 ? '' : 's'} · ${message.durationMs} ms`
                            : ''}
                        </summary>
                        <pre className="mt-2 overflow-x-auto rounded bg-[#202a25] p-3 text-[11px] leading-relaxed text-[#f4f0e7]">
                          <code>{message.sql}</code>
                        </pre>
                      </details>
                    )}

                    {!isUser &&
                      message.columns &&
                      message.rows &&
                      message.rows.length > 0 && (
                        <div className="w-full max-w-[92%] overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)]">
                                {message.columns.map((col) => (
                                  <th
                                    key={col}
                                    scope="col"
                                    className="px-3 py-2 font-semibold whitespace-nowrap text-[var(--text-secondary)]"
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                              {message.rows.map((row, rowIdx) => (
                                <tr
                                  key={rowIdx}
                                  className="hover:bg-[var(--surface-subtle)]"
                                >
                                  {message.columns?.map((col) => (
                                    <td
                                      key={col}
                                      className="px-3 py-1.5 whitespace-nowrap text-[var(--foreground)] tabular-nums"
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

                    {!isUser && message.chart && (
                      <div className="w-full max-w-[92%]">
                        <ChatChart chart={message.chart} />
                      </div>
                    )}

                    {!isUser && message.citations && message.citations.length > 0 && (
                      <div
                        aria-label="Document citations"
                        className="flex w-full max-w-[92%] flex-wrap items-center gap-1.5"
                      >
                        <span className="text-[11px] font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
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
                              onClick={() =>
                                setActiveCitation(isSelected ? null : citation)
                              }
                              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                isSelected
                                  ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                                  : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]'
                              }`}
                            >
                              [{citation.document}, {citation.heading}]
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {!isUser && message.logId !== undefined && (
                      <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <span>Helpful?</span>
                        <button
                          type="button"
                          aria-label="Thumbs up"
                          aria-pressed={message.feedback === 'up'}
                          onClick={() =>
                            void handleFeedback(message.id, message.logId!, 'up')
                          }
                          className={`cursor-pointer rounded border px-2 py-0.5 transition ${
                            message.feedback === 'up'
                              ? 'border-[var(--positive)] bg-[var(--positive-soft)] text-[var(--positive)]'
                              : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]'
                          }`}
                        >
                          👍
                        </button>
                        <button
                          type="button"
                          aria-label="Thumbs down"
                          aria-pressed={message.feedback === 'down'}
                          onClick={() =>
                            void handleFeedback(message.id, message.logId!, 'down')
                          }
                          className={`cursor-pointer rounded border px-2 py-0.5 transition ${
                            message.feedback === 'down'
                              ? 'border-[var(--negative)] bg-[var(--negative-soft)] text-[var(--negative)]'
                              : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]'
                          }`}
                        >
                          👎
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </section>

          {error &&
            (messages[messages.length - 1]?.errorMessage !== error ||
              Boolean(messages[messages.length - 1]?.content)) && (
              <p
                role="alert"
                className="rounded-md border border-[#e3b7b0] bg-[var(--negative-soft)] px-4 py-2.5 text-sm font-medium text-[var(--negative)]"
              >
                {error}
              </p>
            )}

          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5"
          >
            <div className="flex items-end gap-2.5">
              <label htmlFor="chat-input" className="sr-only">
                Ask a question about sales or company policies
              </label>
              <textarea
                ref={textareaRef}
                id="chat-input"
                rows={2}
                maxLength={MAX_MESSAGE_CHARS}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about sales data, trade policies, schemes, or products… (Enter to send, Shift+Enter for newline)"
                disabled={isStreaming}
                className="flex-1 resize-none border-0 bg-transparent px-2 py-1.5 text-sm text-[var(--foreground)] placeholder:text-[var(--text-muted)] outline-none disabled:opacity-60"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="cursor-pointer rounded-md border border-[var(--negative)] bg-[var(--negative)] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="cursor-pointer rounded-md bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Send
                </button>
              )}
            </div>
            {input.length >= 3500 && (
              <p className="px-2 text-right text-[11px] text-[var(--text-secondary)] tabular-nums">
                {input.length.toLocaleString('en-IN')} /{' '}
                {MAX_MESSAGE_CHARS.toLocaleString('en-IN')} characters
              </p>
            )}
          </form>
        </div>

        {activeCitation && (
          <aside
            aria-label="Citation source passage"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 lg:w-96 lg:shrink-0"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
                  Source Passage
                </p>
                <h2 className="mt-0.5 truncate text-sm font-semibold text-[var(--foreground)]">
                  {activeCitation.document}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Section: {activeCitation.heading} · Score:{' '}
                  {typeof activeCitation.score === 'number'
                    ? activeCitation.score.toFixed(2)
                    : '—'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close citation panel"
                onClick={() => setActiveCitation(null)}
                className="cursor-pointer rounded border border-[var(--border-strong)] px-2 py-0.5 text-xs text-[var(--text-secondary)] transition hover:border-[var(--primary)] hover:text-[var(--foreground)]"
              >
                ✕
              </button>
            </div>
            <div className="mt-3 max-h-[55vh] overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-[var(--foreground)]">
              {activeCitation.text}
            </div>
          </aside>
        )}
      </div>
    </main>
  );
}
