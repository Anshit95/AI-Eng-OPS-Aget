import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Send, ChevronDown, ChevronRight, ShieldCheck, AlertTriangle,
  ThumbsUp, ThumbsDown, Sparkles, Wrench, ArrowRight
} from 'lucide-react';
import { api, getCurrentUser } from '../services/api';
import { MarkdownRenderer } from './MarkdownRenderer';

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

const SUGGESTED_PROMPTS = [
  'Why is payments-service slow?',
  'What changed in the last 2 hours?',
  'Has this happened before?',
  'Explain this incident for a non-technical manager',
  'How does rollback approval work?',
];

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
    }
  }, [resetNonce]);

  useEffect(() => {
    api.getDrishtiStatus().then(setStatus).catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveTools, streaming]);

  const sendQuestion = async (qText: string) => {
    const q = qText.trim();
    if (!q || streaming) return;

    setInput('');
    setStreaming(true);
    setLiveTools([]);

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
                copy[lastIdx] = { ...copy[lastIdx], content: (copy[lastIdx].content || '') + piece };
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
        }
      );
    } catch (err: any) {
      setMessages((prev) => {
        const copy = [...prev];
        const lastIdx = copy.length - 1;
        if (lastIdx >= 0) {
          copy[lastIdx] = {
            role: 'assistant',
            content: `Error querying Drishti: ${err.message}`,
            abstained: true,
          };
        }
        return copy;
      });
    } finally {
      setStreaming(false);
      setLiveTools([]);
    }
  };

  const handleFeedback = async (msgIdx: number, messageId: number | undefined, rating: 1 | -1) => {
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

  return (
    <div className="flex flex-col h-full bg-slate-950/95 text-slate-100 rounded-2xl overflow-hidden border border-teal-400/25 shadow-glow-drishti">
      {/* Header with Drishti Indigo -> Teal Theme */}
      <div
        className="px-4 py-3 flex items-center justify-between border-b border-white/10"
        style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #0f766e 100%)' }}
      >
        <div className="flex items-center gap-3">
          <img src="/drishti-icon.svg" alt="Drishti" className="w-9 h-9 rounded-xl shadow-md" />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-white tracking-wide">Drishti</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-teal-200 border border-teal-300/30">
                {status?.execution_mode === 'LIVE_GENAI' ? 'Gemini Grounded' : 'Limited Mode (No LLM)'}
              </span>
            </div>
            <div className="text-[11px] text-teal-200/90 font-mono">
              Sees the incident, proves the cause
            </div>
          </div>
        </div>

        <div className="text-right font-mono text-[10px] text-teal-100/80 hidden sm:block">
          <div>Role: {user?.role || 'Engineer'}</div>
          {status && <div>{status.user_total_tokens || 0} tok • ${(status.user_total_cost_usd || 0).toFixed(4)}</div>}
        </div>
      </div>

      {/* Honest AI Disclaimer + Pre-Scoped Route Context */}
      <div className="px-4 py-1.5 bg-slate-900/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
        <span className="text-amber-300/90 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" />
          AI-generated, verify before acting • Built on Gemini + Project Tools (not custom-trained)
        </span>
        {(contextServiceSlug || contextIncidentId) && (
          <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-400/30">
            Context: {contextIncidentId ? `Incident #${contextIncidentId}` : ''} {contextServiceSlug || ''}
          </span>
        )}
      </div>

      {/* Chat Messages Area */}
      <div className={`flex-1 overflow-y-auto p-4 space-y-4 ${compact ? 'max-h-[420px]' : ''}`}>
        {messages.length === 0 && (
          <div className="py-6 text-center space-y-4">
            <img src="/drishti-icon.svg" alt="Drishti" className="w-12 h-12 mx-auto rounded-2xl opacity-90" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">Ask Drishti about incidents, telemetry, or this platform</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Every claim cites verified tool IDs or documentation sections. If data is missing, Drishti says so.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {SUGGESTED_PROMPTS.map((sp) => (
                <button
                  key={sp}
                  onClick={() => sendQuestion(sp)}
                  className="px-3 py-1.5 rounded-full bg-slate-900 hover:bg-teal-950/70 text-[11px] font-mono text-teal-200 border border-teal-400/25 transition flex items-center gap-1.5"
                >
                  <Sparkles className="w-3 h-3 text-teal-300" />
                  {sp}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => {
          const isUser = m.role === 'user';
          const isExpanded = !!expandedEvidence[idx];
          const hasEvidencePanel = !isUser && ((m.tools_called && m.tools_called.length > 0) || (m.citations && m.citations.length > 0) || m.verifier_result);

          return (
            <div key={idx} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
              {!isUser && (
                <img src="/drishti-icon.svg" alt="Drishti" className="w-7 h-7 rounded-lg flex-shrink-0 mt-0.5" />
              )}

              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 space-y-2 ${
                  isUser
                    ? 'bg-indigo-900/70 border border-indigo-400/30 text-white text-xs'
                    : 'bg-slate-900/90 border border-white/10'
                }`}
              >
                {isUser ? (
                  <div>{m.content}</div>
                ) : (
                  <>
                    <MarkdownRenderer content={m.content || (streaming && idx === messages.length - 1 ? 'Inspecting tools & verifying evidence...' : '')} />

                    {/* Action Proposal Card (never auto-executes) */}
                    {m.proposed_action && m.proposed_action.action_id && (
                      <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-emerald-300">
                          Queued Action #{m.proposed_action.action_id}: {m.proposed_action.action_type} → {m.proposed_action.target_resource} (PENDING_APPROVAL)
                        </span>
                        <Link to="/approvals" className="text-teal-300 hover:underline flex items-center gap-1 whitespace-nowrap">
                          Approval Queue <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                    )}

                    {/* Collapsible Evidence & Verifier Accordion */}
                    {hasEvidencePanel && (
                      <div className="pt-1 border-t border-white/10">
                        <button
                          onClick={() => setExpandedEvidence((p) => ({ ...p, [idx]: !p[idx] }))}
                          className="w-full flex items-center justify-between text-[11px] font-mono text-teal-300 hover:text-teal-200 py-1"
                        >
                          <span className="flex items-center gap-1.5">
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            Evidence ({m.citations?.length || 0}) • Tools ({m.tools_called?.length || 0})
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                            m.verifier_result?.passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                          }`}>
                            {m.verifier_result?.passed ? 'VERIFIER PASSED' : `UNSUPPORTED ${((m.verifier_result?.unsupported_claim_rate || 0) * 100).toFixed(0)}%`}
                          </span>
                        </button>

                        {isExpanded && (
                          <div className="mt-2 p-2.5 rounded-xl bg-slate-950 border border-white/10 space-y-2 text-[11px] font-mono">
                            {m.tools_called && m.tools_called.length > 0 && (
                              <div>
                                <div className="text-[10px] text-slate-400 uppercase mb-1 flex items-center gap-1">
                                  <Wrench className="w-3 h-3 text-teal-300" /> Tools Called
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {m.tools_called.map((tc: any, tIdx: number) => (
                                    <span key={tIdx} className="px-2 py-0.5 rounded bg-slate-900 border border-white/10 text-slate-300">
                                      {tc.tool} → {tc.evidence_id || tc.status}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {m.citations && m.citations.length > 0 && (
                              <div className="space-y-1">
                                <div className="text-[10px] text-slate-400 uppercase">Citations</div>
                                {m.citations.map((c: any, cIdx: number) => (
                                  <div key={cIdx} className="text-[10px] text-slate-300 bg-slate-900/70 p-1.5 rounded">
                                    <span className="text-teal-300 font-bold">[{c.evidence_id}]</span> {c.reference}: {c.finding}
                                  </div>
                                ))}
                              </div>
                            )}

                            {m.verifier_result && (
                              <div className="text-[10px] text-slate-400 flex flex-wrap justify-between gap-2 pt-1 border-t border-white/5">
                                <span className="flex items-center gap-1">
                                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                                  Mode: {m.execution_mode} ({m.model_used})
                                </span>
                                <span>
                                  Tokens: {(m.tokens_in || 0) + (m.tokens_out || 0)} • Cost: ${(m.cost_usd || 0).toFixed(4)} • {m.latency_ms || 0}ms
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Thumbs up / down Feedback */}
                    {m.id && (
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <button
                          onClick={() => handleFeedback(idx, m.id, 1)}
                          title="Helpful & grounded"
                          className={`p-1 rounded hover:bg-emerald-500/20 transition ${m.feedback === 1 ? 'text-emerald-400 bg-emerald-500/20' : 'text-slate-500'}`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleFeedback(idx, m.id, -1)}
                          title="Inaccurate or missing context"
                          className={`p-1 rounded hover:bg-rose-500/20 transition ${m.feedback === -1 ? 'text-rose-400 bg-rose-500/20' : 'text-slate-500'}`}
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

        {streaming && liveTools.length > 0 && (
          <div className="text-[11px] font-mono text-teal-300 px-3 py-1.5 rounded-xl bg-teal-950/30 border border-teal-400/20">
            Running tools: {liveTools.map((t) => t.tool).join(' → ')}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Suggested Chips when chat already started */}
      {messages.length > 0 && !compact && (
        <div className="px-4 py-1.5 border-t border-white/5 flex gap-2 overflow-x-auto">
          {SUGGESTED_PROMPTS.map((sp) => (
            <button
              key={sp}
              onClick={() => sendQuestion(sp)}
              disabled={streaming}
              className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-teal-950/60 text-[10px] font-mono text-slate-300 border border-white/10 whitespace-nowrap"
            >
              {sp}
            </button>
          ))}
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="p-3 border-t border-white/10 bg-slate-900/90 flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={streaming}
          placeholder="Ask Drishti about incidents, telemetry, security, or how to use this app..."
          className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-100 font-mono focus:outline-none focus:border-teal-400"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 transition disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #0f766e 100%)' }}
        >
          <Send className="w-3.5 h-3.5 text-teal-300" />
          <span>{streaming ? '...' : 'Ask'}</span>
        </button>
      </form>
    </div>
  );
};
