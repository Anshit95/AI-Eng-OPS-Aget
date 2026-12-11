import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, Clock } from 'lucide-react';
import { api } from '../services/api';
import { Incident } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const IncidentDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [incident, setIncident] = useState<Incident | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadIncident = () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    api
      .getIncident(Number(id))
      .then(setIncident)
      .catch((e: any) => setError(e.message || 'Failed to load incident'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadIncident();
  }, [id]);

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
        <h2 className="text-base font-semibold text-ink-1 mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-ink-3" aria-hidden="true" />
          <span>Incident Event Timeline</span>
        </h2>

        <div className="space-y-4">
          {incident.timeline.map((t) => (
            <div key={t.id} className="relative pl-5 pb-2 border-l border-border last:border-l-0">
              <div
                className={`absolute -left-1.5 top-1 h-2.5 w-2.5 rounded-full border-2 border-surface ${
                  t.entry_type === 'ALERT'
                    ? 'bg-semantic-critical'
                    : t.entry_type === 'ACTION_EXECUTED'
                    ? 'bg-semantic-ok'
                    : t.entry_type === 'INVESTIGATION_NOTE'
                    ? 'bg-accent'
                    : 'bg-ink-3'
                }`}
                aria-hidden="true"
              />
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div className="text-sm font-medium text-ink-1">{t.title}</div>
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
