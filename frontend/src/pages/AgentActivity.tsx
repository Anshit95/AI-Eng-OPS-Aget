import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Bot, CheckCircle2, Shield, Cpu, Activity, Brain } from 'lucide-react';

export const AgentActivity: React.FC = () => {
  const [status, setStatus] = useState<any | null>(null);
  const [health, setHealth] = useState<any | null>(null);
  const [memory, setMemory] = useState<any | null>(null);
  const [investigations, setInvestigations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.getAgentStatus(),
      api.getAgentHealth(),
      api.getAgentMemory(),
      api.getInvestigations(),
    ])
      .then(([sData, hData, mData, invData]) => {
        setStatus(sData);
        setHealth(hData);
        setMemory(mData);
        setInvestigations(invData);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
          <Bot className="w-6 h-6 text-indigo-400" />
          Agent Health, Trace Spans &amp; Incident Memory
        </h1>
        <p className="text-xs text-slate-400 mt-1 font-mono">
          Model routing, latency/cost telemetry, deterministic claim verification, and learned episodes
        </p>
      </div>

      {/* Agent Health KPIs (Phase 13) */}
      {health && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] font-mono text-slate-400 uppercase">Investigations</div>
            <div className="text-xl font-bold text-white font-mono mt-1">{health.total_investigations}</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] font-mono text-slate-400 uppercase">Avg Latency</div>
            <div className="text-xl font-bold text-cyan-400 font-mono mt-1">{health.avg_latency_ms} ms</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] font-mono text-slate-400 uppercase">Total Cost</div>
            <div className="text-xl font-bold text-emerald-400 font-mono mt-1">${Number(health.total_cost_usd || 0).toFixed(4)}</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] font-mono text-slate-400 uppercase">Unsupported Rate</div>
            <div className="text-xl font-bold text-indigo-400 font-mono mt-1">{((health.avg_unsupported_claim_rate || 0) * 100).toFixed(1)}%</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] font-mono text-slate-400 uppercase">Abstention Rate</div>
            <div className="text-xl font-bold text-amber-400 font-mono mt-1">{((health.abstention_rate || 0) * 100).toFixed(1)}%</div>
          </div>
        </div>
      )}

      {/* Agent Status Card */}
      {status && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <h2 className="text-sm font-bold text-white font-mono flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-400" />
              Runtime Model Routing &amp; Budgets
            </h2>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Agent Status:</span>
                <span className="text-emerald-400 font-bold">{status.status}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Execution Mode:</span>
                <span className="text-cyan-400 font-bold">{status.execution_mode}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Fast / Strong Models:</span>
                <span className="text-indigo-400">{status.fast_model} / {status.strong_model}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Embeddings Engine:</span>
                <span className="text-indigo-400">{status.embedding_model}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">Budget Caps:</span>
                <span className="text-white">
                  {status.budgets?.max_steps} steps • {status.budgets?.max_tokens} tok • ${status.budgets?.max_cost_usd}
                </span>
              </div>
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <h2 className="text-sm font-bold text-white font-mono flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              Active AI Safety &amp; Grounding Controls
            </h2>
            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex items-center gap-2 text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>Untrusted Data Isolation &amp; Secret/PII Redaction</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>Deterministic Verifier: Every claim checked against evidence_ids</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>Human-In-The-Loop Approval + Independent Fresh Telemetry Check</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>Least Privilege RBAC: Read-only tools for investigation &amp; chat</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OpenTelemetry-Compatible Trace Spans */}
      {health && health.recent_spans && health.recent_spans.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-white font-mono flex items-center gap-2 uppercase tracking-wider">
            <Activity className="w-4 h-4 text-cyan-400" />
            Recent Agent Trace Spans
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Agent</th>
                  <th className="py-2 pr-3">Span / Tool</th>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2 pr-3">Tokens</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {health.recent_spans.slice(0, 10).map((sp: any) => (
                  <tr key={sp.id}>
                    <td className="py-2 pr-3 text-indigo-300">{sp.agent_name}</td>
                    <td className="py-2 pr-3 text-slate-200">{sp.tool_name || sp.span_name}</td>
                    <td className="py-2 pr-3 text-slate-400">{sp.model_used}</td>
                    <td className="py-2 pr-3 text-cyan-300">{sp.latency_ms} ms</td>
                    <td className="py-2 pr-3 text-slate-300">{(sp.tokens_in || 0) + (sp.tokens_out || 0)}</td>
                    <td className="py-2 text-emerald-400">{sp.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Phase 7: What the System Learned */}
      {memory && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white font-mono flex items-center gap-2 uppercase tracking-wider">
              <Brain className="w-4 h-4 text-violet-400" />
              What the System Learned ({memory.total_episodes ?? 0} Stored Episodes)
            </h2>
            <span className="text-xs font-mono text-slate-400">
              Human Feedback Records: {memory.total_feedback ?? 0}
            </span>
          </div>
          {(memory.episodes || []).length === 0 ? (
            <div className="text-xs font-mono text-slate-400">No closed incident episodes stored in memory yet.</div>
          ) : (
            <div className="space-y-2">
              {memory.episodes.slice(0, 5).map((ep: any) => (
                <div key={ep.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono flex justify-between gap-4">
                  <div>
                    <span className="text-violet-300 font-bold">{ep.service_slug}</span>: {ep.root_cause}
                  </div>
                  <span className="text-emerald-400 whitespace-nowrap">{ep.outcome} (weight {ep.feedback_score})</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Historical Investigation Executions */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl p-6 space-y-4">
        <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
          Recorded Investigation Executions ({investigations.length})
        </h2>
        <div className="space-y-3">
          {investigations.map((inv) => (
            <div key={inv.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-mono">
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <span className="text-indigo-400 font-bold">Investigation #{inv.id}</span>
                  <span className="text-white">Incident: {inv.incident_number}</span>
                  <span className="text-slate-400">({inv.service_name})</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-cyan-300">{inv.execution_mode || 'DETERMINISTIC_FALLBACK'}</span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans line-clamp-1">{inv.summary}</div>
              </div>
              <div className="text-right">
                <div className="text-emerald-400 font-bold">{(inv.confidence_score * 100).toFixed(0)}% Confidence</div>
                <div className="text-[10px] text-slate-500">{loading ? '...' : new Date(inv.created_at).toLocaleTimeString()}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
