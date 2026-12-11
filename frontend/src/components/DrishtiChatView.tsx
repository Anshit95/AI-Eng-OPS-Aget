import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from 'lucide-react';
import { api, getCurrentUser } from '../services/api';
import { MarkdownRenderer } from './MarkdownRenderer';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

export interface DrishtiMessageUI {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
  execution_mode?: string;
  model_used?: string;
  tools_called?: any[];
  citations?: any[];
  verifier_result?: any;
  proposed_action?: any;
  abstained?: boolean;
  tokens_in?: number;
  tokens_out?: number;
  cost_usd?: number;
  latency_ms?: number;
  feedback?: number | null;
  failed?: boolean;
}

interface DrishtiChatViewProps {
  conversationId?: number | null;
  initialMessages?: DrishtiMessageUI[];
  resetNonce?: number;
  contextServiceSlug?: string | null;
  contextIncidentId?: number | null;
  onConversationCreated?: (convId: number) => void;
  compact?: boolean;
}

const EMPTY_MESSAGES: DrishtiMessageUI[] = [];

export const DrishtiChatView: React.FC<DrishtiChatViewProps> = ({
  conversationId,
  initialMessages = EMPTY_MESSAGES,
  resetNonce = 0,
  contextServiceSlug,
  contextIncidentId,
  onConversationCreated,
  compact = false,
}) => {
  const [messages, setMessages] = useState<DrishtiMessageUI[]>(initialMessages);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveTools, setLiveTools] = useState<any[]>([]);
  const [status, setStatus] = useState<any | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<number, boolean>>({});
  const [activeConvId, setActiveConvId] = useState<number | null>(conversationId || null);
  const [lastPrompt, setLastPrompt] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const user = getCurrentUser();

  useEffect(() => {
    setActiveConvId(conversationId || null);
  }, [conversationId]);

  useEffect(() => {
    if (initialMessages !== EMPTY_MESSAGES) {
      setMessages(initialMessages);
    }
  }, [initialMessages]);

  useEffect(() => {
    if (resetNonce > 0) {
      setActiveConvId(null);
      setMessages([]);
      setLastPrompt('');
    }
  }, [resetNonce]);

  useEffect(() => {
    api.getDrishtiStatus().then(setStatus).catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveTools, streaming]);

  const suggestedPrompts = useMemo(() => {
    if (contextIncidentId && contextServiceSlug) {
      return [
        `Why is ${contextServiceSlug} impacted in Incident #${contextIncidentId}?`,
        `What changed in ${contextServiceSlug} before this incident?`,
        `Has ${contextServiceSlug} had a similar incident before?`,
        'Explain this incident for a non-technical manager',
      ];
    }
    if (contextServiceSlug) {
      return [
        `Why is ${contextServiceSlug} slow or returning errors?`,
        `What recent deployments affected ${contextServiceSlug}?`,
        `Are there open CVEs on ${contextServiceSlug}?`,
        `What runbooks exist for ${contextServiceSlug}?`,
      ];
    }
    if (contextIncidentId) {
      return [
        `Summarize Incident #${contextIncidentId} with evidence citations`,
        'What deployments or CVEs correlate with this incident?',
        'Has this happened before?',
        'How does rollback approval work?',
      ];
    }
    return [
      'Why is payments-service slow?',
      'What changed in the last 2 hours?',
      'Has this happened before?',
      'Explain this incident for a non-technical manager',
      'How does rollback approval work?',
    ];
  }, [contextServiceSlug, contextIncidentId]);

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setMessages((prev) => {
      const copy = [...prev];
      const lastIdx = copy.length - 1;
      if (lastIdx >= 0 && copy[lastIdx].role === 'assistant' && !copy[lastIdx].content) {
        copy[lastIdx] = {
          ...copy[lastIdx],
          content: 'Generation stopped before completion.',
          failed: true,
        };
      }
      return copy;
    });
  };

  const sendQuestion = async (qText: string) => {
    const q = qText.trim();
    if (!q || streaming) return;

    setInput('');
    setLastPrompt(q);
    setStreaming(true);
    setLiveTools([]);

    const controller = new AbortController();
    abortRef.current = controller;

    const userMsg: DrishtiMessageUI = { role: 'user', content: q };
    const placeholderAssistant: DrishtiMessageUI = {
      role: 'assistant',
      content: '',
      execution_mode: status?.execution_mode || 'LIMITED_MODE',
    };
    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);

    try {
      await api.streamDrishtiChat(
        {
          question: q,
          conversation_id: activeConvId,
          context_service_slug: contextServiceSlug || null,
          context_incident_id: contextIncidentId || null,
        },
        {
          onMeta: (meta) => {
            if (meta.conversation_id && meta.conversation_id !== activeConvId) {
              setActiveConvId(meta.conversation_id);
              onConversationCreated?.(meta.conversation_id);
            }
          },
          onTool: (toolEvt) => {
            setLiveTools((prev) => [...prev, toolEvt]);
          },
          onToken: (piece) => {
            setMessages((prev) => {
              const copy = [...prev];
              const lastIdx = copy.length - 1;
              if (lastIdx >= 0 && copy[lastIdx].role === 'assistant') {
                copy[lastIdx] = {
                  ...copy[lastIdx],
                  content: (copy[lastIdx].content || '') + piece,
                };
              }
              return copy;
            });
          },
          onVerified: (finalPayload) => {
            setMessages((prev) => {
              const copy = [...prev];
              const lastIdx = copy.length - 1;
              if (lastIdx >= 0) {
                copy[lastIdx] = {
                  id: finalPayload.message_id,
                  role: 'assistant',
                  content: finalPayload.answer,
                  execution_mode: finalPayload.execution_mode,
                  model_used: finalPayload.model_used,
                  tools_called: finalPayload.tools_called || [],
                  citations: finalPayload.citations || [],
                  verifier_result: finalPayload.verifier_result,
                  proposed_action: finalPayload.proposed_action,
                  abstained: finalPayload.abstained,
                  tokens_in: finalPayload.tokens_in,
                  tokens_out: finalPayload.tokens_out,
                  cost_usd: finalPayload.cost_usd,
                  latency_ms: finalPayload.latency_ms,
                  feedback: null,
                };
              }
              return copy;
            });
            api.getDrishtiStatus().then(setStatus).catch(() => {});
          },
        },
        controller.signal
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setMessages((prev) => {
        const copy = [...prev];
        const lastIdx = copy.length - 1;
        if (lastIdx >= 0) {
          copy[lastIdx] = {
            role: 'assistant',
            content: `Error querying Drishti: ${err.message}`,
            abstained: true,
            failed: true,
          };
        }
        return copy;
      });
    } finally {
      abortRef.current = null;
      setStreaming(false);
      setLiveTools([]);
    }
  };

  const handleFeedback = async (
    msgIdx: number,
    messageId: number | undefined,
    rating: 1 | -1
  ) => {
    if (!messageId) return;
    try {
      await api.sendDrishtiFeedback(messageId, rating);
      setMessages((prev) =>
        prev.map((m, idx) => (idx === msgIdx ? { ...m, feedback: rating } : m))
      );
    } catch (e) {
      console.error(e);
    }
  };

  const isLimitedMode = status && status.execution_mode !== 'LIVE_GENAI';

  return (
    <Card className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-sidebar border-b border-border flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <img src="/drishti-icon.svg" alt="" className="w-8 h-8 rounded-md" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-ink-1">Drishti</span>
              <Badge variant={status?.execution_mode === 'LIVE_GENAI' ? 'accent' : 'warning'}>
                {status?.execution_mode === 'LIVE_GENAI'
                  ? `Gemini Grounded (${status?.strong_model || 'Live'})`
                  : 'Limited Mode (No API Key)'}
              </Badge>
            </div>
            <div className="text-xs text-ink-2">Sees the incident, proves the cause</div>
          </div>
        </div>

        <div className="text-right font-mono text-xs text-ink-2 tabular-nums hidden sm:block">
          <div>Role: {user?.role || 'Engineer'}</div>
          {status && (
            <div className="text-ink-3">
              {status.user_total_tokens || 0} tok · $
              {(status.user_total_cost_usd || 0).toFixed(4)}
            </div>
          )}
        </div>
      </div>

      {/* Honest Verification Notice + Limited Mode Setup Hint */}
      <div className="px-4 py-2 bg-semantic-warning-bg border-b border-semantic-warning-border space-y-1 text-xs text-semantic-warning">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
            <span>
              AI-generated, verify before acting · Built on Gemini + Project Tools (not custom-trained)
            </span>
          </span>
          {(contextServiceSlug || contextIncidentId) && (
            <Badge variant="accent">
              Context: {contextIncidentId ? `Incident #${contextIncidentId}` : ''}{' '}
              {contextServiceSlug || ''}
            </Badge>
          )}
        </div>
        {isLimitedMode && (
          <div className="text-xs text-ink-1">
            <strong>Limited Mode:</strong> Running deterministic tool lookups &amp; hybrid RAG ($0.0000).
            To enable Gemini synthesis, set <code className="font-mono bg-surface px-1 rounded">GEMINI_API_KEY</code> in{' '}
            <code className="font-mono bg-surface px-1 rounded">.env</code> and restart the backend.
          </div>
        )}
      </div>

      {/* Chat Messages Area */}
      <div className={`flex-1 overflow-y-auto p-4 space-y-4 ${compact ? 'max-h-[420px]' : ''}`}>
        {messages.length === 0 && (
          <div className="py-8 text-center space-y-4">
            <img
              src="/drishti-icon.svg"
              alt=""
              className="w-10 h-10 mx-auto rounded-card"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="text-base font-semibold text-ink-1">
                Ask Drishti about incidents, telemetry, or this platform
              </div>
              <p className="text-xs text-ink-2 max-w-md mx-auto">
                Every claim cites verified tool IDs or documentation sections. If data is missing,
                Drishti says so.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {suggestedPrompts.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => sendQuestion(sp)}
                  className="px-3 py-1.5 rounded-full bg-surface hover:bg-subtle text-xs text-ink-1 border border-border transition-colors"
                >
                  {sp}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => {
          const isUser = m.role === 'user';
          const isExpanded = !!expandedEvidence[idx];
          const hasEvidencePanel =
            !isUser &&
            ((m.tools_called && m.tools_called.length > 0) ||
              (m.citations && m.citations.length > 0) ||
              m.verifier_result);

          return (
            <div key={idx} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
              {!isUser && (
                <img
                  src="/drishti-icon.svg"
                  alt=""
                  className="w-7 h-7 rounded-md flex-shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}

              <div
                className={`max-w-[88%] rounded-card px-4 py-3 space-y-2 border ${
                  isUser
                    ? 'bg-accent-tint border-accent/40 text-ink-1 text-sm'
                    : 'bg-surface border-border text-ink-1'
                }`}
              >
                {isUser ? (
                  <div>{m.content}</div>
                ) : (
                  <>
                    <MarkdownRenderer
                      content={
                        m.content ||
                        (streaming && idx === messages.length - 1
                          ? 'Waiting for streamed evidence...'
                          : '')
                      }
                    />

                    {/* Retry button on failed/aborted responses */}
                    {m.failed && lastPrompt && !streaming && (
                      <div className="pt-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => sendQuestion(lastPrompt)}
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry question</span>
                        </Button>
                      </div>
                    )}

                    {/* Action Proposal Card */}
                    {m.proposed_action && m.proposed_action.action_id && (
                      <div className="p-3 rounded-card bg-sidebar border border-border flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-ink-1">
                          Queued Action #{m.proposed_action.action_id}:{' '}
                          {m.proposed_action.action_type} → {m.proposed_action.target_resource}{' '}
                          (PENDING_APPROVAL)
                        </span>
                        <Link
                          to="/approvals"
                          className="text-accent font-medium hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>Approval Queue</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}

                    {/* Collapsible Evidence & Verifier Accordion */}
                    {hasEvidencePanel && (
                      <div className="pt-2 border-t border-border">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedEvidence((p) => ({ ...p, [idx]: !p[idx] }))
                          }
                          className="w-full flex items-center justify-between text-xs font-medium text-ink-2 hover:text-ink-1 py-1"
                        >
                          <span className="flex items-center gap-1.5">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>
                              Evidence ({m.citations?.length || 0}) · Tools (
                              {m.tools_called?.length || 0})
                            </span>
                          </span>
                          <Badge variant={m.verifier_result?.passed ? 'ok' : 'warning'}>
                            {m.verifier_result?.passed
                              ? 'Verifier passed'
                              : `Unsupported ${(
                                  (m.verifier_result?.unsupported_claim_rate || 0) * 100
                                ).toFixed(0)}%`}
                          </Badge>
                        </button>

                        {isExpanded && (
                          <div className="mt-2 p-3 rounded-card bg-sidebar border border-border space-y-2.5 text-xs">
                            {m.tools_called && m.tools_called.length > 0 && (
                              <div>
                                <div className="text-xs font-medium text-ink-2 mb-1 flex items-center gap-1">
                                  <Wrench className="w-3.5 h-3.5 text-ink-3" aria-hidden="true" />
                                  <span>Tools Called</span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {m.tools_called.map((tc: any, tIdx: number) => (
                                    <span
                                      key={tIdx}
                                      className="px-2 py-0.5 rounded bg-surface border border-border font-mono text-ink-1"
                                    >
                                      {tc.tool} → {tc.evidence_id || tc.status}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {m.citations && m.citations.length > 0 && (
                              <div className="space-y-1">
                                <div className="text-xs font-medium text-ink-2">Citations</div>
                                {m.citations.map((c: any, cIdx: number) => (
                                  <div
                                    key={cIdx}
                                    className="text-xs text-ink-1 bg-surface border border-border p-2 rounded-card"
                                  >
                                    <span className="font-mono text-accent font-semibold">
                                      [{c.evidence_id}]
                                    </span>{' '}
                                    {c.reference}: {c.finding}
                                  </div>
                                ))}
                              </div>
                            )}

                            {m.verifier_result && (
                              <div className="text-xs text-ink-2 font-mono flex flex-wrap justify-between gap-2 pt-2 border-t border-border tabular-nums">
                                <span className="flex items-center gap-1">
                                  <ShieldCheck
                                    className="w-3.5 h-3.5 text-semantic-ok"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Mode: {m.execution_mode} ({m.model_used})
                                  </span>
                                </span>
                                <span>
                                  Tokens: {(m.tokens_in || 0) + (m.tokens_out || 0)} · Cost: $
                                  {(m.cost_usd || 0).toFixed(4)} · {m.latency_ms || 0}ms
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Feedback Buttons */}
                    {m.id && (
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => handleFeedback(idx, m.id, 1)}
                          aria-label="Mark answer helpful"
                          className={`p-1.5 rounded hover:bg-subtle transition-colors ${
                            m.feedback === 1
                              ? 'text-semantic-ok bg-semantic-ok-bg'
                              : 'text-ink-3'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedback(idx, m.id, -1)}
                          aria-label="Mark answer inaccurate"
                          className={`p-1.5 rounded hover:bg-subtle transition-colors ${
                            m.feedback === -1
                              ? 'text-semantic-critical bg-semantic-critical-bg'
                              : 'text-ink-3'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Real streamed tool events */}
        {streaming && (
          <div className="text-xs font-mono text-ink-2 px-3 py-2 rounded-card bg-sidebar border border-border space-y-1">
            <div className="font-medium text-ink-1">
              {liveTools.length > 0
                ? 'Streamed tool execution:'
                : 'Connecting to Drishti stream...'}
            </div>
            {liveTools.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {liveTools.map((t, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded bg-surface border border-border text-ink-1"
                  >
                    {t.tool} ({t.status || 'done'})
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Context-Aware Suggested Follow-up Chips */}
      {messages.length > 0 && !compact && (
        <div className="px-4 py-2 border-t border-border bg-sidebar flex gap-2 overflow-x-auto">
          {suggestedPrompts.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => sendQuestion(sp)}
              disabled={streaming}
              className="px-2.5 py-1 rounded-full bg-surface hover:bg-subtle text-xs text-ink-2 hover:text-ink-1 border border-border whitespace-nowrap disabled:opacity-50"
            >
              {sp}
            </button>
          ))}
        </div>
      )}

      {/* Input Bar with Stop & Retry */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="p-3 border-t border-border bg-surface flex gap-2"
      >
        <label htmlFor="drishti-chat-input" className="sr-only">
          Ask Drishti a question
        </label>
        <input
          id="drishti-chat-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={streaming}
          placeholder="Ask Drishti about incidents, telemetry, security, or how to use this app..."
          className="flex-1 px-3 py-2 rounded-card bg-surface border border-border text-sm text-ink-1 placeholder-ink-3 focus:outline-none focus:border-accent"
        />
        {streaming ? (
          <Button type="button" variant="danger" onClick={stopStreaming}>
            <Square className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stop</span>
          </Button>
        ) : (
          <Button type="submit" variant="primary" disabled={!input.trim()}>
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ask</span>
          </Button>
        )}
      </form>
    </Card>
  );
};
