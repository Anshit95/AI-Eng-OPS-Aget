import React, { useEffect, useState } from 'react';
import { Brain, CheckCircle2, Cpu, Shield } from 'lucide-react';
import { api } from '../services/api';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';
import { Stat } from '../components/ui/Stat';

export const AgentActivity: React.FC = () => {
  const [status, setStatus] = useState<any | null>(null);
  const [health, setHealth] = useState<any | null>(null);
  const [memory, setMemory] = useState<any | null>(null);
  const [investigations, setInvestigations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    setError(null);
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
      .catch((e: any) => setError(e.message || 'Failed to load agent activity'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const spanColumns: DataTableColumn<any>[] = [
    {
      key: 'agent',
      header: 'Agent',
      render: (sp) => <span className="font-mono font-medium text-ink-1">{sp.agent_name}</span>,
    },
    {
      key: 'tool',
      header: 'Span / Tool',
      render: (sp) => <span className="font-mono text-ink-2">{sp.tool_name || sp.span_name}</span>,
    },
    {
      key: 'model',
      header: 'Model',
      render: (sp) => <span className="font-mono text-ink-3">{sp.model_used}</span>,
    },
    {
      key: 'latency',
      header: 'Latency',
      render: (sp) => <span className="font-mono text-ink-1 tabular-nums">{sp.latency_ms} ms</span>,
    },
    {
      key: 'tokens',
      header: 'Tokens',
      render: (sp) => (
        <span className="font-mono text-ink-2 tabular-nums">
          {(sp.tokens_in || 0) + (sp.tokens_out || 0)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      render: (sp) => <Badge variant="ok">{sp.status}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Activity & Trace Spans"
        description="Model routing, latency and cost metrics, deterministic claim verification, and episode memory."
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}
      {loading && !status ? <PageSkeleton rows={4} /> : null}

      {health && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <Stat label="Investigations" value={health.total_investigations} />
          <Stat label="Avg Latency" value={`${health.avg_latency_ms} ms`} />
          <Stat label="Total Cost" value={`$${Number(health.total_cost_usd || 0).toFixed(4)}`} />
          <Stat
            label="Unsupported Rate"
            value={`${((health.avg_unsupported_claim_rate || 0) * 100).toFixed(1)}%`}
          />
          <Stat
            label="Abstention Rate"
            value={`${((health.abstention_rate || 0) * 100).toFixed(1)}%`}
          />
        </div>
      )}

      {status && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="p-6 space-y-4">
            <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-ink-3" aria-hidden="true" />
              <span>Model Routing &amp; Budgets</span>
            </h2>
            <div className="divide-y divide-border text-xs">
              <div className="flex justify-between py-2">
                <span className="text-ink-2">Agent Status</span>
                <Badge variant="ok">{status.status}</Badge>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-ink-2">Execution Mode</span>
                <span className="font-mono font-medium text-ink-1">{status.execution_mode}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-ink-2">Fast / Strong Models</span>
                <span className="font-mono text-ink-1">
                  {status.fast_model} / {status.strong_model}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-ink-2">Embeddings Engine</span>
                <span className="font-mono text-ink-1">{status.embedding_model}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-ink-2">Budget Caps</span>
                <span className="font-mono text-ink-1 tabular-nums">
                  {status.budgets?.max_steps} steps · {status.budgets?.max_tokens} tok · $
                  {status.budgets?.max_cost_usd}
                </span>
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
              <Shield className="w-4 h-4 text-ink-3" aria-hidden="true" />
              <span>Safety &amp; Grounding Controls</span>
            </h2>
            <ul className="space-y-2.5 text-xs text-ink-2">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-semantic-ok flex-shrink-0" aria-hidden="true" />
                <span>Untrusted data isolation &amp; secret/PII redaction before LLM calls</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-semantic-ok flex-shrink-0" aria-hidden="true" />
                <span>Deterministic verifier checks numbers, SHAs, and evidence IDs</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-semantic-ok flex-shrink-0" aria-hidden="true" />
                <span>Approval-gated remediation with independent telemetry verification</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-semantic-ok flex-shrink-0" aria-hidden="true" />
                <span>Least-privilege RBAC across read-only investigation &amp; chat tools</span>
              </li>
            </ul>
          </Card>
        </div>
      )}

      {health && health.recent_spans && health.recent_spans.length > 0 && (
        <section aria-label="Recent agent trace spans" className="space-y-3">
          <h2 className="text-base font-semibold text-ink-1">Recent Trace Spans</h2>
          <DataTable
            columns={spanColumns}
            rows={health.recent_spans.slice(0, 10)}
            rowKey={(sp, idx) => sp.id || idx}
          />
        </section>
      )}

      {memory && (
        <Card className="p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
              <Brain className="w-4 h-4 text-ink-3" aria-hidden="true" />
              <span>Incident Memory ({memory.total_episodes ?? 0} Stored Episodes)</span>
            </h2>
            <span className="text-xs text-ink-2 tabular-nums">
              Feedback records: {memory.total_feedback ?? 0}
            </span>
          </div>
          {(memory.episodes || []).length === 0 ? (
            <p className="text-xs text-ink-2">No closed incident episodes stored in memory yet.</p>
          ) : (
            <div className="space-y-2">
              {memory.episodes.slice(0, 5).map((ep: any) => (
                <div
                  key={ep.id}
                  className="p-3 rounded-card bg-sidebar border border-border text-xs flex flex-wrap justify-between gap-3"
                >
                  <div>
                    <span className="font-mono font-semibold text-ink-1">{ep.service_slug}</span>:{' '}
                    <span className="text-ink-2">{ep.root_cause}</span>
                  </div>
                  <Badge variant="ok">
                    {ep.outcome} (weight {ep.feedback_score})
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card className="p-6 space-y-4">
        <h2 className="text-base font-semibold text-ink-1">
          Recorded Investigations ({investigations.length})
        </h2>
        <div className="divide-y divide-border border border-border rounded-card">
          {investigations.map((inv) => (
            <div
              key={inv.id}
              className="p-4 bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-mono font-semibold text-accent">Investigation #{inv.id}</span>
                  <span className="font-mono text-ink-1">{inv.incident_number}</span>
                  <span className="text-ink-2">({inv.service_name})</span>
                  <Badge variant="neutral">
                    {inv.execution_mode || 'DETERMINISTIC_FALLBACK'}
                  </Badge>
                </div>
                <div className="text-ink-2 line-clamp-1">{inv.summary}</div>
              </div>
              <div className="text-left sm:text-right flex-shrink-0 tabular-nums">
                <div className="text-semantic-ok font-semibold font-mono">
                  {(inv.confidence_score * 100).toFixed(0)}% Confidence
                </div>
                <div className="text-ink-3 font-mono mt-0.5">
                  {loading ? '...' : new Date(inv.created_at).toLocaleTimeString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
