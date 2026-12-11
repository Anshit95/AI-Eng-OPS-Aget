import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  MessageSquare,
  Play,
  Search,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { api } from '../services/api';
import { Incident, Investigation } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const InvestigationWorkspace: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState<number>(1);
  const [investigation, setInvestigation] = useState<Investigation | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionProposed, setActionProposed] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [assistantReply, setAssistantReply] = useState<any | null>(null);
  const [asking, setAsking] = useState(false);

  const loadIncidentsList = () => {
    setLoadingList(true);
    setError(null);
    api
      .getIncidents()
      .then((data) => {
        setIncidents(data);
        const incIdParam = searchParams.get('incident_id');
        if (incIdParam) {
          setSelectedIncidentId(Number(incIdParam));
        } else if (data.length > 0) {
          setSelectedIncidentId(data[0].id);
        }
      })
      .catch((e: any) => setError(e.message || 'Failed to load incidents'))
      .finally(() => setLoadingList(false));
  };

  useEffect(() => {
    loadIncidentsList();
  }, [searchParams]);

  const runInvestigation = async () => {
    setLoading(true);
    setError(null);
    setActionProposed(false);
    setFeedbackMsg(null);
    try {
      const res = await api.runInvestigation(selectedIncidentId);
      setInvestigation(res);
    } catch (e: any) {
      setError(e.message || 'Investigation failed');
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
      alert('Failed to propose action: ' + e.message);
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
      setFeedbackMsg(
        correct
          ? 'Feedback recorded: root cause confirmed.'
          : 'Feedback recorded: flagged for learning loop.'
      );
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

  const selectedIncident = incidents.find((i) => i.id === selectedIncidentId);
  const agentTraces = investigation?.agent_traces || [];

  const sevVariant = (sev: Incident['severity']): BadgeVariant =>
    sev === 'P0' ? 'critical' : sev === 'P1' ? 'warning' : 'info';

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Investigation Workspace"
        description="Evidence-grounded multi-agent investigation with independent critic and deterministic claim verifier."
        actions={
          <>
            <select
              aria-label="Select incident to investigate"
              value={selectedIncidentId}
              onChange={(e) => setSelectedIncidentId(Number(e.target.value))}
              className="px-3 py-2 bg-surface border border-border rounded-card text-xs text-ink-1 focus:outline-none focus:border-accent"
            >
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  [{inc.severity}] {inc.incident_number}: {inc.service_slug}
                </option>
              ))}
            </select>

            <Button
              variant="primary"
              size="md"
              loading={loading}
              onClick={runInvestigation}
            >
              {!loading && <Play className="w-4 h-4" aria-hidden="true" />}
              <span>{loading ? 'Investigating...' : 'Run investigation'}</span>
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadIncidentsList} />}
      {loadingList && incidents.length === 0 ? <PageSkeleton rows={3} /> : null}

      {selectedIncident && (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant={sevVariant(selectedIncident.severity)}>
              {selectedIncident.severity}
            </Badge>
            <span className="font-mono font-semibold text-ink-1">
              {selectedIncident.incident_number}
            </span>
            <span className="font-mono text-ink-2">({selectedIncident.service_slug})</span>
            <span className="text-ink-1 font-medium">{selectedIncident.title}</span>
          </div>
          <div className="font-mono text-ink-3 tabular-nums">
            Triggered: {new Date(selectedIncident.triggered_at).toLocaleTimeString()}
          </div>
        </Card>
      )}

      {agentTraces.length > 0 && (
        <Card className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink-1">
              Multi-Agent Reasoning Pipeline ({agentTraces.length} Agents)
            </span>
            <Badge variant="ok">Every tool result registered with stable evidence ID</Badge>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {agentTraces.map((tr, idx) => (
              <div key={idx} className="p-3 rounded-card bg-sidebar border border-border space-y-1">
                <div className="font-mono font-semibold text-accent">{tr.agent}</div>
                <div className="text-ink-2">{tr.conclusion}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {investigation && (
        <div className="space-y-6">
          {(investigation.abstained ||
            investigation.needs_human_review ||
            (investigation.injection_flags && investigation.injection_flags.length > 0)) && (
            <div
              role="alert"
              className="p-4 rounded-card bg-semantic-warning-bg border border-semantic-warning-border flex items-start gap-3 text-xs"
            >
              <AlertTriangle
                className="w-4 h-4 text-semantic-warning flex-shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <div className="font-semibold text-semantic-warning">
                  {investigation.abstained
                    ? 'Abstained — Escalated to Human Engineer'
                    : 'Human Review Flagged'}
                </div>
                {investigation.abstention_reason && (
                  <div className="text-ink-1">{investigation.abstention_reason}</div>
                )}
                {investigation.injection_flags && investigation.injection_flags.length > 0 && (
                  <div className="text-semantic-critical font-mono">
                    Security Alert: {investigation.injection_flags.length} prompt-injection
                    pattern(s) detected and isolated in untrusted data.
                  </div>
                )}
              </div>
            </div>
          )}

          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="accent">
                  {investigation.execution_mode || 'DETERMINISTIC_FALLBACK'}
                </Badge>
                <Badge variant="neutral">
                  Unsupported Claims: {((investigation.unsupported_claim_rate || 0) * 100).toFixed(0)}%
                </Badge>
                <Badge variant="neutral">
                  Tokens: {investigation.token_usage?.total_tokens ?? 0} ($
                  {(investigation.token_usage?.cost_usd ?? investigation.cost_usd ?? 0).toFixed(4)})
                </Badge>
              </div>
              <span className="text-xs font-mono text-semantic-ok font-semibold tabular-nums">
                Calibrated Confidence: {(investigation.confidence_score * 100).toFixed(0)}%
              </span>
            </div>

            <p className="text-sm text-ink-1 leading-relaxed">{investigation.summary}</p>

            {investigation.impact_statement && (
              <div className="p-3 rounded-card bg-sidebar border border-border text-xs text-ink-2">
                <strong className="text-ink-1 mr-1.5">Business Impact:</strong>
                {investigation.impact_statement}
              </div>
            )}

            {investigation.critic_verdict && (
              <div
                className={`p-3 rounded-card border text-xs ${
                  investigation.critic_verdict.agrees_with_top_hypothesis
                    ? 'bg-semantic-ok-bg border-semantic-ok-border text-semantic-ok'
                    : 'bg-semantic-critical-bg border-semantic-critical-border text-semantic-critical'
                }`}
              >
                <strong className="font-mono mr-1.5">
                  Critic Verdict (
                  {investigation.critic_verdict.agrees_with_top_hypothesis ? 'Agrees' : 'Disagrees'}):
                </strong>
                {investigation.critic_verdict.critique_summary}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border text-xs">
              <div className="text-ink-2">
                {feedbackMsg || 'Rate diagnosis accuracy to improve incident memory:'}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => handleFeedback(true)}>
                  <ThumbsUp className="w-3.5 h-3.5 text-semantic-ok" aria-hidden="true" />
                  <span>Accurate</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => handleFeedback(false)}>
                  <ThumbsDown className="w-3.5 h-3.5 text-semantic-critical" aria-hidden="true" />
                  <span>Inaccurate</span>
                </Button>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-6 space-y-4">
              <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
                <Search className="w-4 h-4 text-ink-3" aria-hidden="true" />
                <span>Ranked Root-Cause Hypotheses</span>
              </h2>

              <div className="space-y-3">
                {investigation.root_cause_hypotheses.length === 0 && (
                  <p className="text-xs text-ink-2">No unsupported hypotheses asserted.</p>
                )}
                {investigation.root_cause_hypotheses.map((h, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-card bg-sidebar border border-border space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-semibold text-accent">
                        Rank #{h.rank}
                      </span>
                      <Badge variant={h.verified !== false ? 'ok' : 'critical'}>
                        {h.verified !== false ? 'Verified' : 'Rejected'}
                      </Badge>
                    </div>
                    <div className="text-sm font-semibold text-ink-1">{h.title}</div>
                    <p className="text-xs text-ink-2">{h.description}</p>
                    {h.evidence_ids && h.evidence_ids.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {h.evidence_ids.map((eid) => (
                          <Badge key={eid} variant="accent">
                            {eid}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-4">
              <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
                <FileText className="w-4 h-4 text-ink-3" aria-hidden="true" />
                <span>Evidence Citations ({investigation.evidence_citations.length})</span>
              </h2>

              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {investigation.evidence_citations.map((c, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-card bg-sidebar border border-border text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="accent">{c.evidence_id || c.source_type}</Badge>
                      <span className="text-ink-3 font-mono truncate max-w-xs">{c.reference}</span>
                    </div>
                    <p className="text-ink-1 pt-1">{c.finding}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="p-6 space-y-4">
            <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-semantic-ok" aria-hidden="true" />
              <span>Controlled Remediation Plan</span>
            </h2>

            {actionProposed && (
              <div className="p-3 rounded-card bg-semantic-ok-bg border border-semantic-ok-border text-semantic-ok text-xs font-medium">
                Remediation action proposed. Redirecting to Approval Queue...
              </div>
            )}

            <div className="space-y-3">
              {investigation.recommendations.length === 0 && (
                <p className="text-xs text-ink-2">No automated action proposed.</p>
              )}
              {investigation.recommendations.map((rec, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-card bg-sidebar border border-border flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="ok">ACTION: {rec.action_type}</Badge>
                      <span className="text-xs font-mono text-ink-1 font-semibold">
                        Target: {rec.target_resource}
                      </span>
                      {rec.blast_radius && rec.blast_radius.length > 0 && (
                        <span className="text-xs font-mono text-semantic-warning">
                          Blast Radius: {rec.blast_radius.join(', ')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-2">{rec.rationale}</p>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => proposeAction(rec)}
                    disabled={actionProposed}
                  >
                    Propose action
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-ink-3" aria-hidden="true" />
            <span>Read-Only Ops Assistant</span>
          </h2>
          <span className="text-xs text-ink-2">
            Cites evidence IDs · Refuses direct mutations
          </span>
        </div>

        <form onSubmit={askAssistant} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="ops-assistant-input" className="sr-only">
            Ask a read-only question about this incident
          </label>
          <input
            id="ops-assistant-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask e.g. 'Why is payments-service slow?' or 'What changed recently?'"
            className="flex-1 px-3 py-2 rounded-card bg-surface border border-border text-sm text-ink-1 placeholder-ink-3 focus:outline-none focus:border-accent"
          />
          <Button type="submit" variant="primary" size="md" loading={asking}>
            {asking ? 'Querying...' : 'Ask Copilot'}
          </Button>
        </form>

        {assistantReply && (
          <div className="p-4 rounded-card bg-sidebar border border-border space-y-2 text-xs">
            <div className="flex items-center justify-between font-mono text-ink-2">
              <span>Mode: {assistantReply.execution_mode}</span>
              <Badge variant={assistantReply.abstained ? 'warning' : 'ok'}>
                {assistantReply.abstained ? 'Abstained / Guarded' : 'Evidence Grounded'}
              </Badge>
            </div>
            <p className="text-sm text-ink-1 leading-relaxed">{assistantReply.answer}</p>
            {assistantReply.citations && assistantReply.citations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {assistantReply.citations.map((c: any, idx: number) => (
                  <Badge key={idx} variant="accent">
                    {c.evidence_id}: {c.reference}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
};
