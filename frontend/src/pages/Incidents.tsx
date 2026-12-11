import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bot, Plus, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { Incident } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const Incidents: React.FC = () => {
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSeverity, setNewSeverity] = useState('P2');
  const [newServiceId, setNewServiceId] = useState(1);
  const [services, setServices] = useState<any[]>([]);

  const loadIncidents = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getIncidents(statusFilter || undefined, severityFilter || undefined);
      setIncidents(data);
    } catch (e: any) {
      setError(e.message || 'Failed to load incidents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIncidents();
    api.getServices().then(setServices).catch(() => {});
  }, [severityFilter, statusFilter]);

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await api.createIncident({
        title: newTitle,
        service_id: Number(newServiceId),
        severity: newSeverity,
      });
      setShowCreateModal(false);
      setNewTitle('');
      setSuccessMsg(`Declared ${created.incident_number || 'incident'} (${newSeverity}).`);
      loadIncidents();
    } catch (e: any) {
      setError(e.message || 'Failed to declare incident');
    } finally {
      setCreating(false);
    }
  };

  const severityVariant = (sev: Incident['severity']): BadgeVariant =>
    sev === 'P0' ? 'critical' : sev === 'P1' ? 'warning' : sev === 'P2' ? 'info' : 'neutral';

  const statusVariant = (st: Incident['status']): BadgeVariant =>
    st === 'TRIGGERED'
      ? 'critical'
      : st === 'INVESTIGATING'
      ? 'warning'
      : st === 'RESOLVED'
      ? 'ok'
      : 'neutral';

  const columns: DataTableColumn<Incident>[] = [
    {
      key: 'severity',
      header: 'Severity',
      render: (inc) => <Badge variant={severityVariant(inc.severity)}>{inc.severity}</Badge>,
    },
    {
      key: 'incident_number',
      header: 'Incident #',
      render: (inc) => (
        <span className="font-mono font-medium text-ink-1 tabular-nums">{inc.incident_number}</span>
      ),
    },
    {
      key: 'service',
      header: 'Service',
      render: (inc) => <span className="font-mono text-ink-2">{inc.service_slug}</span>,
    },
    {
      key: 'title',
      header: 'Summary',
      render: (inc) => <span className="text-ink-1 font-medium">{inc.title}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (inc) => <Badge variant={statusVariant(inc.status)}>{inc.status}</Badge>,
    },
    {
      key: 'triggered',
      header: 'Triggered',
      render: (inc) => (
        <span className="font-mono text-xs text-ink-3 tabular-nums">
          {new Date(inc.triggered_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (inc) => (
        <div className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <Link to={`/investigation?incident_id=${inc.id}`}>
            <Button variant="secondary" size="sm">
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Investigate</span>
            </Button>
          </Link>
          <Link to={`/incidents/${inc.id}`}>
            <Button variant="ghost" size="sm">Details</Button>
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incident Operations & Triage"
        description="Incident queue, severity tracking (P0–P3), and automated investigation triggers."
        actions={
          <>
            <select
              aria-label="Filter incidents by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="px-3 py-2 bg-surface border border-border rounded-card text-xs text-ink-1 focus:outline-none focus:border-accent"
            >
              <option value="">All Severities</option>
              <option value="P0">P0 (Critical Outage)</option>
              <option value="P1">P1 (Major Degradation)</option>
              <option value="P2">P2 (Moderate Impact)</option>
              <option value="P3">P3 (Minor)</option>
            </select>

            <select
              aria-label="Filter incidents by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-surface border border-border rounded-card text-xs text-ink-1 focus:outline-none focus:border-accent"
            >
              <option value="">All Statuses</option>
              <option value="TRIGGERED">TRIGGERED</option>
              <option value="INVESTIGATING">INVESTIGATING</option>
              <option value="RESOLVED">RESOLVED</option>
            </select>

            <Button variant="primary" size="md" onClick={() => setShowCreateModal(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Declare incident</span>
            </Button>

            <Button
              variant="secondary"
              size="md"
              loading={loading}
              onClick={loadIncidents}
              aria-label="Refresh incidents list"
            >
              {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadIncidents} />}
      {successMsg && (
        <div
          role="status"
          className="p-3 rounded-card bg-semantic-ok-bg border border-semantic-ok-border text-semantic-ok text-xs font-medium"
        >
          {successMsg}
        </div>
      )}

      {loading && incidents.length === 0 ? (
        <PageSkeleton rows={5} />
      ) : (
        <DataTable
          columns={columns}
          rows={incidents}
          rowKey={(inc) => inc.id}
          onRowClick={(inc) => navigate(`/incidents/${inc.id}`)}
          emptyState={
            <EmptyState
              title="No matching incidents"
              description="Adjust severity or status filters, or declare a new operational incident."
            />
          }
        />
      )}

      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-incident-title"
          className="fixed inset-0 bg-ink-1/35 z-50 flex items-center justify-center p-4"
        >
          <Card elevated className="w-full max-w-md p-6">
            <h2 id="create-incident-title" className="text-base font-semibold text-ink-1 mb-4">
              Declare Operational Incident
            </h2>
            <form onSubmit={handleCreateIncident} className="space-y-4">
              <div>
                <label htmlFor="incident-title-input" className="block text-xs font-medium text-ink-1 mb-1">
                  Incident Summary
                </label>
                <input
                  id="incident-title-input"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  required
                  placeholder="e.g. Latency degradation on checkout API"
                  className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label htmlFor="incident-service-select" className="block text-xs font-medium text-ink-1 mb-1">
                  Impacted Service
                </label>
                <select
                  id="incident-service-select"
                  value={newServiceId}
                  onChange={(e) => setNewServiceId(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 focus:outline-none focus:border-accent"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.tier})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="incident-severity-select" className="block text-xs font-medium text-ink-1 mb-1">
                  Initial Severity
                </label>
                <select
                  id="incident-severity-select"
                  value={newSeverity}
                  onChange={(e) => setNewSeverity(e.target.value)}
                  className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 focus:outline-none focus:border-accent"
                >
                  <option value="P0">P0 - Critical Outage</option>
                  <option value="P1">P1 - Major Impact</option>
                  <option value="P2">P2 - Moderate Impact</option>
                  <option value="P3">P3 - Minor Issue</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <Button type="button" variant="secondary" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={creating}>
                  {creating ? 'Creating...' : 'Create incident'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
};
