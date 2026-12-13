import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, Clock } from 'lucide-react';
import { api } from '../services/api';
import { ActionRequest, Deployment, Incident, Investigation } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

interface UnifiedTimelineEvent {
  id: string;
  timestamp: string;
  category: 'Alert' | 'Deploy' | 'AI Finding' | 'Approval' | 'Verification' | 'Event';
  title: string;
  description?: string;
}

export const IncidentDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [incident, setIncident] = useState<Incident | null>(null);
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [actions, setActions] = useState<ActionRequest[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadIncident = () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    Promise.all([
      api.getIncident(Number(id)),
      api.getInvestigations().catch(() => [] as Investigation[]),
      api.getActions().catch(() => [] as ActionRequest[]),
      api.getDeployments().catch(() => [] as Deployment[]),
    ])
      .then(([inc, invs, acts, deps]) => {
        setIncident(inc);
        setInvestigations(invs);
        setActions(acts);
        setDeployments(deps);
      })
      .catch((e: any) => setError(e.message || 'Failed to load incident'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadIncident();
  }, [id]);

  const unifiedTimeline = useMemo<UnifiedTimelineEvent[]>(() => {
    if (!incident) return [];
    const events: UnifiedTimelineEvent[] = [];

    for (const t of incident.timeline || []) {
      events.push({
        id: `tl-${t.id}`,
        timestamp: t.timestamp,
        category:
          t.entry_type === 'ALERT'
            ? 'Alert'
            : t.entry_type === 'ACTION_EXECUTED'
            ? 'Verification'
            : t.entry_type === 'INVESTIGATION_NOTE'
            ? 'AI Finding'
            : 'Event',
        title: t.title,
        description: t.description,
      });
    }

    for (const d of deployments) {
      if (d.service_id === incident.service_id) {
        events.push({
          id: `dep-${d.id}`,
          timestamp: d.created_at,
          category: 'Deploy',
          title: `Deployment ${d.version} (${d.environment})`,
          description: `Commit ${d.commit_sha.slice(0, 10)} by ${d.deployed_by} · ML risk ${d.risk_score}`,
        });
      }
    }

    for (const inv of investigations) {
      if (inv.incident_id === incident.id) {
        events.push({
          id: `inv-${inv.id}`,
          timestamp: inv.created_at,
          category: 'AI Finding',
          title: `AI Investigation #${inv.id} (${(inv.confidence_score * 100).toFixed(0)}% confidence)`,
          description: inv.summary,
        });
      }
    }

    for (const act of actions) {
      if (act.incident_id === incident.id) {
        events.push({
          id: `act-${act.id}`,
          timestamp: act.created_at,
          category: 'Approval',
          title: `Remediation ${act.action_type} → ${act.target_resource} (${act.status})`,
          description: act.approved_by_email
            ? `Requested by ${act.requested_by_email} · Signed off by ${act.approved_by_email}`
            : `Requested by ${act.requested_by_email} · Awaiting approval`,
        });
        if (act.verification_result) {
          events.push({
            id: `ver-${act.id}`,
            timestamp: act.updated_at || act.created_at,
            category: 'Verification',
            title: `Post-Action Telemetry Verification (${act.verification_result.health_check_status || 'VERIFIED'})`,
            description: act.verification_result.metrics_observed
              ? `Error rate: ${act.verification_result.metrics_observed.error_rate_post}% · p99: ${act.verification_result.metrics_observed.latency_p99_post_ms}ms`
              : undefined,
          });
        }
      }
    }

    return events.sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }, [incident, deployments, investigations, actions]);

  if (loading) {
    return <PageSkeleton rows={4} />;
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={loadIncident} />;
  }

  if (!incident) {
    return (
      <div className="text-center py-16 text-semantic-critical text-sm font-medium">
        Incident not found
      </div>
    );
  }

  const severityVariant = (sev: Incident['severity']): BadgeVariant =>
    sev === 'P0' ? 'critical' : sev === 'P1' ? 'warning' : sev === 'P2' ? 'info' : 'neutral';

  const catVariant = (cat: UnifiedTimelineEvent['category']): BadgeVariant =>
    cat === 'Alert'
      ? 'critical'
      : cat === 'Deploy'
      ? 'warning'
      : cat === 'AI Finding'
      ? 'accent'
      : cat === 'Verification'
      ? 'ok'
      : 'neutral';

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink-1 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Incidents</span>
        </Link>
      </div>

      <Card className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 mb-2">
            <Badge variant={severityVariant(incident.severity)}>{incident.severity}</Badge>
            <span className="text-xs font-mono font-semibold text-ink-1 tabular-nums">
              {incident.incident_number}
            </span>
            <span className="text-xs font-mono text-ink-2">
              service: {incident.service_slug}
            </span>
          </div>
          <h1 className="text-xl font-semibold text-ink-1">{incident.title}</h1>
          {incident.description && (
            <p className="text-sm text-ink-2 mt-1">{incident.description}</p>
          )}
        </div>

        <Link to={`/investigation?incident_id=${incident.id}`} className="flex-shrink-0">
          <Button variant="primary" size="md">
            <Bot className="w-4 h-4" aria-hidden="true" />
            <span>AI Root-Cause Investigation</span>
          </Button>
        </Link>
      </Card>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
            <Clock className="w-4 h-4 text-ink-3" aria-hidden="true" />
            <span>Unified Incident Timeline</span>
          </h2>
          <span className="text-xs text-ink-2">
            Alerts · Deploys · AI Findings · Approvals · Verification
          </span>
        </div>

        <div className="space-y-4">
          {unifiedTimeline.map((t) => (
            <div key={t.id} className="relative pl-5 pb-2 border-l border-border last:border-l-0">
              <div
                className={`absolute -left-1.5 top-1 h-2.5 w-2.5 rounded-full border-2 border-surface ${
                  t.category === 'Alert'
                    ? 'bg-semantic-critical'
                    : t.category === 'Verification'
                    ? 'bg-semantic-ok'
                    : t.category === 'AI Finding'
                    ? 'bg-accent'
                    : t.category === 'Deploy'
                    ? 'bg-semantic-warning'
                    : 'bg-ink-3'
                }`}
                aria-hidden="true"
              />
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={catVariant(t.category)}>{t.category}</Badge>
                  <span className="text-sm font-medium text-ink-1">{t.title}</span>
                </div>
                <div className="text-xs font-mono text-ink-3 tabular-nums">
                  {new Date(t.timestamp).toLocaleString()}
                </div>
              </div>
              {t.description && <div className="text-xs text-ink-2 mt-1">{t.description}</div>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
