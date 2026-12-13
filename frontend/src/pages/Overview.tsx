import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bot, Eye, Lock, RefreshCw, Shield, Terminal } from 'lucide-react';
import { api, getCurrentUser } from '../services/api';
import { DashboardOverview, Incident } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton, ErrorBanner } from '../components/ui/Skeleton';
import { Stat } from '../components/ui/Stat';
import { OnboardingTour } from '../components/OnboardingTour';

export const Overview: React.FC = () => {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const role = user?.role || 'Viewer';

  const [data, setData] = useState<DashboardOverview | null>(null);
  const [activeIncidents, setActiveIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeWindow, setTimeWindow] = useState<'15m' | '1h' | '6h' | '24h'>('1h');
  const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const [overviewRes, incidentsRes] = await Promise.all([
        api.getDashboardOverview(),
        api.getIncidents().catch(() => [] as Incident[]),
      ]);
      setData(overviewRes);
      setActiveIncidents(
        incidentsRes.filter(
          (i) => i.status === 'TRIGGERED' || i.status === 'INVESTIGATING'
        )
      );
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  if (loading && !data) {
    return <PageSkeleton rows={3} />;
  }

  if (error) {
    return <ErrorBanner message={`Error loading overview: ${error}`} onRetry={fetchOverview} />;
  }

  if (!data) return null;

  const sevRank: Record<Incident['severity'], number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
  const sortedActiveIncidents = [...activeIncidents].sort(
    (a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9)
  );
  const urgentIncident = sortedActiveIncidents[0] || null;

  const serviceHealth = data.service_health ?? data.health_score;
  const telemetrySeries: Record<'15m' | '1h' | '6h' | '24h', number[]> = {
    '15m': [22, 28, 45, 88, 92, 95, 89, 78, 84, 91, 94, 86],
    '1h': [14, 16, 18, 22, 34, 65, 88, 92, 95, 91, 87, 89],
    '6h': [12, 13, 14, 12, 15, 18, 24, 40, 72, 89, 93, 88],
    '24h': [10, 12, 11, 14, 13, 12, 16, 20, 35, 68, 90, 86],
  };
  const telemetryBars = telemetrySeries[timeWindow];

  const roleHeader = {
    Administrator: {
      title: 'Cluster Operations Overview',
      subtitle: 'Pending governance approvals, service health, and active incident triage.',
    },
    'Security Analyst': {
      title: 'Security & Incident Overview',
      subtitle: 'Open CVEs, suspicious IAM activity, and affected services.',
    },
    Engineer: {
      title: 'Service Reliability Overview',
      subtitle: 'Service health, deployment risk, and active incidents.',
    },
    Viewer: {
      title: 'Service Reliability Overview',
      subtitle: 'Read-only operational status, active incidents, and postmortem summaries.',
    },
  }[role] || {
    title: 'Operations Overview',
    subtitle: 'Active incidents, service health, and deployment telemetry.',
  };

  const severityVariant = (sev: Incident['severity']): BadgeVariant =>
    sev === 'P0' ? 'critical' : sev === 'P1' ? 'warning' : sev === 'P2' ? 'info' : 'neutral';

  const statusVariant = (status: Incident['status']): BadgeVariant =>
    status === 'TRIGGERED'
      ? 'critical'
      : status === 'INVESTIGATING'
      ? 'warning'
      : status === 'RESOLVED'
      ? 'ok'
      : 'neutral';

  const incidentColumns: DataTableColumn<Incident>[] = [
    {
      key: 'severity',
      header: 'Severity',
      render: (inc) => <Badge variant={severityVariant(inc.severity)}>{inc.severity}</Badge>,
    },
    {
      key: 'number',
      header: 'Incident',
      render: (inc) => (
        <span className="font-mono font-medium text-ink-1 tabular-nums">{inc.incident_number}</span>
      ),
    },
    {
      key: 'service',
      header: 'Service',
      render: (inc) => (
        <span className="font-mono text-ink-2">{inc.service_slug || inc.service_name || '-'}</span>
      ),
    },
    {
      key: 'title',
      header: 'Summary',
      render: (inc) => <span className="font-medium text-ink-1">{inc.title}</span>,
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
      header: 'Action',
      align: 'right',
      render: (inc) => (
        <Link
          to={`/incidents/${inc.id}`}
          onClick={(e) => e.stopPropagation()}
          className="text-xs font-medium text-accent hover:text-accent-hover underline-offset-2 hover:underline"
        >
          View
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={roleHeader.title}
        description={roleHeader.subtitle}
        actions={
          <>
            {role === 'Security Analyst' && (
              <Link to="/security">
                <Button variant="primary" size="md">
                  <Shield className="w-4 h-4" aria-hidden="true" />
                  <span>Security findings</span>
                </Button>
              </Link>
            )}
            {role === 'Engineer' && (
              <Link to="/deployments">
                <Button variant="primary" size="md">
                  <Terminal className="w-4 h-4" aria-hidden="true" />
                  <span>Deployment risk</span>
                </Button>
              </Link>
            )}
            {role === 'Administrator' && (
              <Link to="/approvals">
                <Button variant="primary" size="md">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>Review approvals</span>
                </Button>
              </Link>
            )}
            {role !== 'Viewer' && (
              <Link to="/investigation">
                <Button variant="secondary" size="md">
                  <Bot className="w-4 h-4" aria-hidden="true" />
                  <span>Investigate</span>
                </Button>
              </Link>
            )}
            <Button
              variant="secondary"
              size="md"
              loading={loading}
              onClick={fetchOverview}
              aria-label="Refresh operational summary"
            >
              {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
              <span className="sr-only sm:not-sr-only">Refresh</span>
            </Button>
          </>
        }
      />

      {/* 0. First-run checklist & guided tour */}
      <OnboardingTour />

      {/* 1. Most Urgent Incident & Next Action */}
      {urgentIncident ? (
        <Card className="p-5 border-l-4 border-l-semantic-critical">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-semantic-critical">
                  Most urgent incident
                </span>
                <Badge variant={severityVariant(urgentIncident.severity)}>
                  {urgentIncident.severity}
                </Badge>
                <span className="font-mono text-xs font-semibold text-ink-1">
                  {urgentIncident.incident_number}
                </span>
                <span className="font-mono text-xs text-ink-2">
                  {urgentIncident.service_slug || urgentIncident.service_name}
                </span>
              </div>
              <h2 className="text-base font-semibold text-ink-1">{urgentIncident.title}</h2>
              <p className="text-xs text-ink-2">
                Next action:{' '}
                {role === 'Viewer'
                  ? 'Review incident details and postmortem status.'
                  : urgentIncident.severity === 'P0'
                  ? 'Run root-cause investigation and prepare rollback approval.'
                  : 'Inspect incident telemetry and triage recent deployments.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              {role !== 'Viewer' && (
                <Link to={`/investigation?incident_id=${urgentIncident.id}`}>
                  <Button variant="primary" size="sm">
                    <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Investigate now</span>
                  </Button>
                </Link>
              )}
              <Link to={`/incidents/${urgentIncident.id}`}>
                <Button variant="secondary" size="sm">View incident</Button>
              </Link>
              <Link to="/drishti">
                <Button variant="ghost" size="sm">Ask Drishti</Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-ink-2">
            <Badge variant="ok" dot>All clear</Badge>
            <span>No active P0–P3 incidents require immediate intervention.</span>
          </div>
          <Link to="/incidents" className="text-xs font-medium text-accent hover:underline">
            View history
          </Link>
        </Card>
      )}

      {role === 'Viewer' && (
        <Card className="px-4 py-3 bg-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-ink-2">
            <Eye className="w-4 h-4 text-ink-3 flex-shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-medium text-ink-1">Read-only access:</strong> Rollback proposals,
              approvals, and operational mutations are disabled for Viewer accounts.
            </span>
          </div>
          <Link to="/reports" className="text-xs font-medium text-accent hover:text-accent-hover">
            View postmortems →
          </Link>
        </Card>
      )}

      {/* 1. Summary Stat Row */}
      <section aria-label="Operational summary metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Stat
            label="Service health"
            value={`${serviceHealth}%`}
            meta="score (0–100)"
            footer={
              <div>
                <div className="w-full h-1.5 bg-subtle rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      serviceHealth >= 80
                        ? 'bg-semantic-ok'
                        : serviceHealth >= 50
                        ? 'bg-semantic-warning'
                        : 'bg-semantic-critical'
                    }`}
                    style={{ width: `${serviceHealth}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap justify-between gap-1 text-xs text-ink-2 tabular-nums">
                  <span>{data.services.healthy} healthy</span>
                  <span className="text-semantic-warning font-medium">
                    {data.services.degraded} degraded
                  </span>
                  <span className="text-semantic-critical font-medium">
                    {data.services.critical} critical
                  </span>
                </div>
              </div>
            }
          />

          <Stat
            label="Active incidents"
            value={data.incidents.total_active}
            meta={`${data.incidents.p0} P0 outage`}
            footer={
              <div className="flex flex-wrap gap-1.5 tabular-nums">
                <Badge variant="critical">P0: {data.incidents.p0}</Badge>
                <Badge variant="warning">P1: {data.incidents.p1}</Badge>
                <Badge variant="info">P2: {data.incidents.p2}</Badge>
              </div>
            }
          />

          <Stat
            label="Open security findings"
            value={data.security.open_vulnerabilities}
            meta="open CVEs"
            footer={
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-semantic-critical font-medium">
                  {data.security.critical_cves} critical
                </span>
                <span className="text-ink-2">
                  {data.security.suspicious_iam_events} IAM alerts
                </span>
              </div>
            }
          />

          <Stat
            label="Mean deployment risk"
            value={data.deployments.avg_risk_score}
            meta="/ 1.0 index"
            footer={
              <span className="tabular-nums">
                Across {data.deployments.recent_count} recent releases
              </span>
            }
          />
        </div>
      </section>

      {/* 2. Active Incidents Table */}
      <section aria-label="Active incidents">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-ink-1">Active Incidents</h2>
          <Link
            to="/incidents"
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
          >
            <span>All incidents</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
        <DataTable
          columns={incidentColumns}
          rows={sortedActiveIncidents}
          rowKey={(inc) => inc.id}
          onRowClick={(inc) => navigate(`/incidents/${inc.id}`)}
          emptyState={
            <EmptyState
              title="No active incidents"
              description="All monitored services have resolved open incident queues."
            />
          }
        />
      </section>

      {/* 3. Latency & Error Pressure Chart */}
      <section aria-label="Error and latency pressure chart">
        <Card className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-ink-1">
                Cluster Error &amp; Latency Pressure
              </h2>
              <p className="text-xs text-ink-2 mt-0.5">
                Simulated cluster pressure index (%) across the selected window
              </p>
            </div>
            <div
              role="group"
              aria-label="Chart time window"
              className="inline-flex items-center bg-sidebar p-1 rounded-card border border-border"
            >
              {(['15m', '1h', '6h', '24h'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={timeWindow === w}
                  onClick={() => setTimeWindow(w)}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors duration-150 ${
                    timeWindow === w
                      ? 'bg-accent text-white'
                      : 'text-ink-2 hover:text-ink-1 hover:bg-subtle'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3">
            {/* Y-axis unit labels */}
            <div
              aria-hidden="true"
              className="flex flex-col justify-between h-40 text-xs font-mono text-ink-3 tabular-nums py-1 pr-1"
            >
              <span>100%</span>
              <span>75%</span>
              <span>50%</span>
              <span>0%</span>
            </div>

            {/* Plot area */}
            <div className="relative flex-1">
              {/* Gridlines in #ECE9E1 */}
              <div className="absolute inset-0 h-40 flex flex-col justify-between pointer-events-none">
                <div className="border-t border-border-grid" />
                <div className="border-t border-dashed border-semantic-critical/40" />
                <div className="border-t border-border-grid" />
                <div className="border-b border-border" />
              </div>

              <div className="relative z-10 h-40 flex items-end gap-2 px-1">
                {telemetryBars.map((val, idx) => {
                  const aboveThreshold = val > 75;
                  return (
                    <div
                      key={idx}
                      className="relative flex-1 h-full flex items-end justify-center"
                      onMouseEnter={() => setHoveredBucket(idx)}
                      onMouseLeave={() => setHoveredBucket(null)}
                    >
                      {hoveredBucket === idx && (
                        <div className="absolute -top-8 z-20 px-2 py-1 rounded bg-ink-1 text-white text-xs font-mono tabular-nums whitespace-nowrap shadow-popover">
                          t-{telemetryBars.length - idx}: {val}%
                        </div>
                      )}
                      <div
                        role="img"
                        className="w-full rounded-t transition-colors duration-150"
                        style={{
                          height: `${val}%`,
                          backgroundColor: aboveThreshold
                            ? 'rgba(180, 35, 24, 0.78)'
                            : 'rgba(43, 76, 126, 0.70)',
                        }}
                        aria-label={`Bucket t-${telemetryBars.length - idx}: ${val} percent`}
                      />
                    </div>
                  );
                })}
              </div>

              {/* X-axis tick labels */}
              <div className="mt-2 flex justify-between px-1 text-xs font-mono text-ink-3 tabular-nums">
                {telemetryBars.map((_, idx) => (
                  <span key={idx} className="flex-1 text-center">
                    {idx % 2 === 0 || idx === telemetryBars.length - 1
                      ? `t-${telemetryBars.length - idx}`
                      : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-3 h-3 rounded-sm"
                  style={{ backgroundColor: 'rgba(43, 76, 126, 0.70)' }}
                />
                <span>Nominal pressure index (%)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-3 h-3 rounded-sm"
                  style={{ backgroundColor: 'rgba(180, 35, 24, 0.78)' }}
                />
                <span>Above 75% alert threshold</span>
              </span>
            </div>
            <span className="text-ink-3">Window: last {timeWindow}</span>
          </div>
        </Card>
      </section>

      {/* 4. Two-Column Service Health Snapshot & Event Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-ink-1">Monitored Services</h2>
              <p className="text-xs text-ink-2">Service tier summary and quick drill-down links</p>
            </div>
            <Link
              to="/services"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
            >
              <span>Service catalog</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="divide-y divide-border">
            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-ink-1 font-mono">
                  payments-service <span className="text-ink-3 font-sans text-xs">(Tier-1)</span>
                </div>
                <div className="text-xs text-ink-2 mt-0.5">
                  Error rate 18.5% following v2.4.2 release
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Badge variant="critical">CRITICAL</Badge>
                {role !== 'Viewer' && (
                  <Link to="/investigation">
                    <Button variant="secondary" size="sm">Investigate</Button>
                  </Link>
                )}
              </div>
            </div>

            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-ink-1 font-mono">
                  auth-service <span className="text-ink-3 font-sans text-xs">(Tier-1)</span>
                </div>
                <div className="text-xs text-ink-2 mt-0.5">
                  Open finding: CVE-2024-21626 in container runtime
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Badge variant="warning">DEGRADED</Badge>
                <Link to="/security">
                  <Button variant="secondary" size="sm">Triage CVE</Button>
                </Link>
              </div>
            </div>

            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-ink-1 font-mono">
                  order-processing <span className="text-ink-3 font-sans text-xs">(Tier-2)</span>
                </div>
                <div className="text-xs text-ink-2 mt-0.5">
                  Canary memory pressure (92% utilization)
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Badge variant="warning">DEGRADED</Badge>
                <Link to="/deployments">
                  <Button variant="secondary" size="sm">Review release</Button>
                </Link>
              </div>
            </div>

            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-ink-1 font-mono">
                  notification-service <span className="text-ink-3 font-sans text-xs">(Tier-3)</span>
                </div>
                <div className="text-xs text-ink-2 mt-0.5">Nominal baseline (0.04% error rate)</div>
              </div>
              <Badge variant="ok">HEALTHY</Badge>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-ink-1">Recent Activity</h2>
            <span className="text-xs text-ink-3">Chronological</span>
          </div>

          <div className="space-y-4">
            {data.recent_activity.map((ev) => (
              <div key={ev.id} className="relative pl-5 pb-2 border-l border-border last:border-l-0">
                <div
                  className={`absolute -left-1.5 top-1 h-2.5 w-2.5 rounded-full border-2 border-surface ${
                    ev.type === 'ALERT'
                      ? 'bg-semantic-critical'
                      : ev.type === 'ACTION_EXECUTED'
                      ? 'bg-semantic-ok'
                      : ev.type === 'INVESTIGATION_NOTE'
                      ? 'bg-accent'
                      : 'bg-ink-3'
                  }`}
                  aria-hidden="true"
                />
                <div className="text-xs font-medium text-ink-1">{ev.title}</div>
                {ev.description && <div className="text-xs text-ink-2 mt-0.5">{ev.description}</div>}
                <div className="text-xs font-mono text-ink-3 mt-1 tabular-nums">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
