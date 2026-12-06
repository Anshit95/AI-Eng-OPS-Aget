import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { Investigation, Incident } from '../types';
import {
  Bot, CheckCircle2, AlertTriangle, ShieldAlert,
  Search, FileText, Play, MessageSquare, ThumbsUp, ThumbsDown
} from 'lucide-react';

export const InvestigationWorkspace: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState<number>(1);
  const [investigation, setInvestigation] = useState<Investigation | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionProposed, setActionProposed] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Ops Assistant Chat (Phase 9)
  const [question, setQuestion] = useState('');
  const [assistantReply, setAssistantReply] = useState<any | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    api.getIncidents().then((data) => {
      setIncidents(data);
      const incIdParam = searchParams.get('incident_id');
      if (incIdParam) {
        setSelectedIncidentId(Number(incIdParam));
      } else if (data.length > 0) {
        setSelectedIncidentId(data[0].id);
      }
    }).catch(console.error);
  }, [searchParams]);

  const runInvestigation = async () => {
    setLoading(true);
    setActionProposed(false);
    setFeedbackMsg(null);
    try {
      const res = await api.runInvestigation(selectedIncidentId);
      setInvestigation(res);
    } catch (e: any) {
      alert("Investigation failed: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  const proposeAction = async (rec: any) => {
    try {
      await api.proposeAction({
        action_type: rec.action_type,
        target_resource: rec.target_resource,
        parameters: rec.parameters,
        incident_id: selectedIncidentId,
        investigation_id: investigation?.id,
      });
      setActionProposed(true);
      setTimeout(() => navigate('/approvals'), 1200);
    } catch (e: any) {
      alert("Failed to propose action: " + e.message);
    }
  };

  const handleFeedback = async (correct: boolean) => {
    if (!investigation) return;
    try {
      await api.submitFeedback({
        investigation_id: investigation.id,
        is_correct_root_cause: correct,
        notes: correct ? 'Confirmed by engineer' : 'Flagged inaccurate by engineer',
      });
      setFeedbackMsg(correct ? 'Feedback recorded: root cause confirmed.' : 'Feedback recorded: flagged for learning loop.');
    } catch (e: any) {
      alert('Feedback failed: ' + e.message);
    }
  };

  const askAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    try {
      const res = await api.askOpsAssistant(question, selectedIncident?.service_slug);
      setAssistantReply(res);
    } catch (err: any) {
      alert('Assistant failed: ' + err.message);
    } finally {
      setAsking(false);
    }
  };

  const selectedIncident = incidents.find(i => i.id === selectedIncidentId);
  const agentTraces = investigation?.agent_traces || [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Bot className="w-6 h-6 text-indigo-400" />
            AI Operations Investigation Workspace
          </h1>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            Evidence-Grounded Multi-Agent Supervisor • Independent Critic • Deterministic Claim Verifier
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedIncidentId}
            onChange={(e) => setSelectedIncidentId(Number(e.target.value))}
            className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
          >
            {incidents.map((inc) => (
              <option key={inc.id} value={inc.id}>
                [{inc.severity}] {inc.incident_number}: {inc.service_slug}
              </option>
            ))}
          </select>

          <button
            onClick={runInvestigation}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/30 transition disabled:opacity-50"
          >
            <Play className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Investigating...' : 'Run Agent Investigation'}
          </button>
        </div>
      </div>

      {/* Target Incident Context Card */}
      {selectedIncident && (
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between text-xs font-mono">
          <div className="flex items-center gap-3">
            <span className={`px-2 py-0.5 rounded font-bold border ${
              selectedIncident.severity === 'P0' ? 'bg-rose-500/20 text-rose-400 border-rose-500/40' : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
            }`}>
              {selectedIncident.severity}
            </span>
            <span className="text-white font-bold">{selectedIncident.incident_number}</span>
            <span className="text-slate-400">({selectedIncident.service_slug})</span>
            <span className="text-slate-300 font-sans truncate max-w-lg">{selectedIncident.title}</span>
          </div>
          <div className="text-slate-400">
            Triggered: {new Date(selectedIncident.triggered_at).toLocaleTimeString()}
          </div>
        </div>
      )}

      {/* Multi-Agent Trace Sequence */}
      {agentTraces.length > 0 && (
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <div className="text-xs font-semibold text-slate-300 mb-3 flex items-center justify-between font-mono">
            <span>Multi-Agent Reasoning Pipeline ({agentTraces.length} Agents)</span>
            <span className="text-emerald-400 text-[11px]">✓ Every Tool Result Registered With Stable Evidence ID</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
            {agentTraces.map((tr, idx) => (
              <div key={idx} className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                <div className="text-indigo-400 font-bold">{tr.agent}</div>
                <div className="text-[11px] text-slate-300 font-sans">{tr.conclusion}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Investigation Results */}
      {investigation && (
        <div className="space-y-6">
          {/* Abstention / Human Review Banner */}
          {(investigation.abstained || investigation.needs_human_review || (investigation.injection_flags && investigation.injection_flags.length > 0)) && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 flex items-start gap-3 text-xs">
              <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-amber-300 font-mono">
                  {investigation.abstained ? 'ABSTAINED — ESCALATED TO HUMAN ENGINEER' : 'HUMAN REVIEW FLAGGED'}
                </div>
                {investigation.abstention_reason && (
                  <div className="text-slate-200">{investigation.abstention_reason}</div>
                )}
                {investigation.injection_flags && investigation.injection_flags.length > 0 && (
                  <div className="text-rose-300 font-mono">
                    Security Alert: {investigation.injection_flags.length} prompt-injection pattern(s) detected and isolated in untrusted data.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Executive Summary Card */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-indigo-500/30 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded text-[11px] font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 font-bold">
                  {investigation.execution_mode || 'DETERMINISTIC_FALLBACK'}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300">
                  Unsupported Claims: {((investigation.unsupported_claim_rate || 0) * 100).toFixed(0)}%
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300">
                  Tokens: {investigation.token_usage?.total_tokens ?? 0} (${(investigation.token_usage?.cost_usd ?? investigation.cost_usd ?? 0).toFixed(4)})
                </span>
              </div>
              <span className="text-xs font-mono text-emerald-400 font-bold">
                Calibrated Confidence: {(investigation.confidence_score * 100).toFixed(0)}%
              </span>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed font-sans">
              {investigation.summary}
            </p>

            {investigation.impact_statement && (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
                <span className="font-mono text-cyan-400 font-bold mr-2">NON-ENGINEER IMPACT:</span>
                {investigation.impact_statement}
              </div>
            )}

            {/* Critic Verdict */}
            {investigation.critic_verdict && (
              <div className={`p-3 rounded-xl border text-xs ${
                investigation.critic_verdict.agrees_with_top_hypothesis
                  ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-950/30 border-rose-500/40 text-rose-200'
              }`}>
                <span className="font-mono font-bold mr-2">
                  CRITIC VERDICT ({investigation.critic_verdict.agrees_with_top_hypothesis ? 'AGREES' : 'DISAGREES'}):
                </span>
                {investigation.critic_verdict.critique_summary}
              </div>
            )}

            {/* Human Feedback Loop */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs font-mono">
              <div className="text-slate-400">
                {feedbackMsg || 'Rate diagnosis accuracy to improve incident memory:'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleFeedback(true)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                >
                  <ThumbsUp className="w-3.5 h-3.5" /> Accurate
                </button>
                <button
                  onClick={() => handleFeedback(false)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30"
                >
                  <ThumbsDown className="w-3.5 h-3.5" /> Inaccurate
                </button>
              </div>
            </div>
          </div>

          {/* Root-Cause Hypotheses & Evidence Citations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <h2 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                <Search className="w-4 h-4 text-indigo-400" />
                Ranked Root-Cause Hypotheses
              </h2>

              <div className="space-y-3">
                {investigation.root_cause_hypotheses.length === 0 && (
                  <div className="text-xs text-slate-400 font-mono">No unsupported hypotheses asserted.</div>
                )}
                {investigation.root_cause_hypotheses.map((h, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-400 font-mono">Rank #{h.rank}</span>
                      <span className={`text-[11px] font-mono font-bold ${h.verified !== false ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {h.verified !== false ? 'VERIFIED' : 'REJECTED'}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white">{h.title}</div>
                    <p className="text-xs text-slate-400">{h.description}</p>
                    {h.evidence_ids && h.evidence_ids.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {h.evidence_ids.map((eid) => (
                          <span key={eid} className="px-1.5 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/30 text-[10px] font-mono text-indigo-300">
                            {eid}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <h2 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" />
                Auditable Evidence Citations ({investigation.evidence_citations.length})
              </h2>

              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {investigation.evidence_citations.map((c, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-300">
                        {c.evidence_id || c.source_type}
                      </span>
                      <span className="text-slate-500 text-[10px] truncate max-w-xs">{c.reference}</span>
                    </div>
                    <p className="text-slate-300 text-[11px] font-sans pt-1">{c.finding}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recommended Remediation Action */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-emerald-500/30">
            <h2 className="text-sm font-bold text-white font-mono mb-4 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Controlled Remediation Plan
            </h2>

            {actionProposed && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono">
                ✓ Remediation Action proposed successfully! Redirecting to Approval Queue...
              </div>
            )}

            <div className="space-y-3">
              {investigation.recommendations.length === 0 && (
                <div className="text-xs text-slate-400 font-mono">No automated action proposed.</div>
              )}
              {investigation.recommendations.map((rec, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                        ACTION: {rec.action_type}
                      </span>
                      <span className="text-xs font-mono text-slate-300 font-bold">Target: {rec.target_resource}</span>
                      {rec.blast_radius && rec.blast_radius.length > 0 && (
                        <span className="text-[10px] font-mono text-amber-300">
                          Blast Radius: {rec.blast_radius.join(', ')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">{rec.rationale}</p>
                  </div>

                  <button
                    onClick={() => proposeAction(rec)}
                    disabled={actionProposed}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/30 transition whitespace-nowrap"
                  >
                    Propose Controlled Action →
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Phase 9: Natural-Language Read-Only Ops Assistant */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white font-mono flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-cyan-400" />
            Read-Only Natural-Language Ops Assistant
          </h2>
          <span className="text-[10px] font-mono text-slate-400">
            Cites evidence IDs • Refuses mutations directly
          </span>
        </div>

        <form onSubmit={askAssistant} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask e.g. 'Why is payments-service slow?' or 'What changed recently?'"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={asking}
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold transition disabled:opacity-50"
          >
            {asking ? 'Querying...' : 'Ask Copilot'}
          </button>
        </form>

        {assistantReply && (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
              <span>Mode: {assistantReply.execution_mode}</span>
              <span>{assistantReply.abstained ? 'ABSTAINED / GUARDED' : 'EVIDENCE GROUNDED'}</span>
            </div>
            <p className="text-slate-200 leading-relaxed">{assistantReply.answer}</p>
            {assistantReply.citations && assistantReply.citations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {assistantReply.citations.map((c: any, idx: number) => (
                  <span key={idx} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono text-cyan-300">
                    {c.evidence_id}: {c.reference}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
