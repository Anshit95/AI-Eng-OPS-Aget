import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { api } from '../services/api';
import { Service } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const Services: React.FC = () => {
  const [services, setServices] = useState<Service[]>([]);
  const [selectedService, setSelectedService] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  const loadServices = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getServices(tierFilter || undefined, statusFilter || undefined);
      setServices(data);
    } catch (e: any) {
      setError(e.message || 'Failed to load services');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, [tierFilter, statusFilter]);

  const viewService = async (slug: string) => {
    try {
      const detail = await api.getServiceDetails(slug);
      setSelectedService(detail);
    } catch (e) {
      alert('Failed to load details: ' + e);
    }
  };

  const statusVariant = (status: Service['status']): BadgeVariant =>
    status === 'HEALTHY' ? 'ok' : status === 'DEGRADED' ? 'warning' : 'critical';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service Catalog"
        description="Registered microservices, active release versions, and simulated telemetry series."
        actions={
          <>
            <select
              aria-label="Filter services by tier"
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="px-3 py-2 bg-surface border border-border rounded-card text-xs text-ink-1 focus:outline-none focus:border-accent"
            >
              <option value="">All Tiers</option>
              <option value="Tier-1">Tier-1 (Mission Critical)</option>
              <option value="Tier-2">Tier-2 (Core)</option>
              <option value="Tier-3">Tier-3 (Internal)</option>
            </select>

            <select
              aria-label="Filter services by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-surface border border-border rounded-card text-xs text-ink-1 focus:outline-none focus:border-accent"
            >
              <option value="">All Statuses</option>
              <option value="HEALTHY">HEALTHY</option>
              <option value="DEGRADED">DEGRADED</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>

            <Button
              variant="secondary"
              size="md"
              loading={loading}
              onClick={loadServices}
              aria-label="Refresh services catalog"
            >
              {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadServices} />}

      {loading && services.length === 0 ? (
        <PageSkeleton rows={3} />
      ) : services.length === 0 ? (
        <EmptyState
          title="No matching services"
          description="Try clearing the tier or status filters."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {services.map((s) => (
            <Card
              key={s.id}
              onClick={() => viewService(s.slug)}
              className="p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <Badge variant={statusVariant(s.status)}>{s.status}</Badge>
                  <span className="text-xs font-mono text-ink-3">{s.tier}</span>
                </div>

                <h2 className="text-sm font-semibold text-ink-1 font-mono">{s.name}</h2>
                <p className="text-xs text-ink-2 mt-1 line-clamp-2">
                  {s.description || 'Managed microservice'}
                </p>
              </div>

              <div className="mt-5 pt-3 border-t border-border flex items-center justify-between text-xs text-ink-2">
                <div className="font-mono">
                  <span className="text-ink-3">Version </span>
                  <span className="text-ink-1 font-medium">{s.active_version}</span>
                </div>
                <span className="text-ink-3">{s.owner_team_name || 'Core Platform'}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {selectedService && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-drawer-title"
          className="fixed inset-0 bg-ink-1/35 z-50 flex justify-end"
        >
          <div className="w-full max-w-xl bg-surface h-full border-l border-border p-6 overflow-y-auto space-y-6 shadow-popover">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-border">
              <div>
                <h2 id="service-drawer-title" className="text-lg font-semibold text-ink-1 font-mono">
                  {selectedService.service.name}
                </h2>
                <div className="text-xs text-ink-2 font-mono mt-1">
                  Active Version: {selectedService.service.active_version} · {selectedService.service.tier}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                aria-label="Close service details"
                className="p-1.5 text-ink-2 hover:text-ink-1 rounded-card hover:bg-subtle"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-card bg-sidebar border border-border grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-ink-3">Language:</span>{' '}
                <span className="text-ink-1 font-medium font-mono">{selectedService.service.language}</span>
              </div>
              <div>
                <span className="text-ink-3">Framework:</span>{' '}
                <span className="text-ink-1 font-medium font-mono">{selectedService.service.framework}</span>
              </div>
              <div>
                <span className="text-ink-3">Owner Team:</span>{' '}
                <span className="text-ink-1 font-medium">{selectedService.service.owner_team}</span>
              </div>
              <div className="truncate">
                <span className="text-ink-3">Repository:</span>{' '}
                <span className="text-accent font-mono">{selectedService.service.repo_url}</span>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-ink-1 mb-3">Simulated Telemetry Datapoints</h3>
              <div className="space-y-2">
                {selectedService.metrics_series.slice(-5).map((m: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-3 rounded-card bg-surface border border-border text-xs grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums"
                  >
                    <div>
                      <div className="text-ink-3">Error Rate</div>
                      <div
                        className={`font-mono font-medium mt-0.5 ${
                          m.error_rate > 5 ? 'text-semantic-critical' : 'text-semantic-ok'
                        }`}
                      >
                        {m.error_rate}%
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-3">p99 Latency</div>
                      <div className="text-ink-1 font-mono mt-0.5">{m.latency_p99}ms</div>
                    </div>
                    <div>
                      <div className="text-ink-3">DB Latency</div>
                      <div className="text-ink-1 font-mono mt-0.5">{m.db_latency}ms</div>
                    </div>
                    <div>
                      <div className="text-ink-3">CPU Load</div>
                      <div className="text-ink-1 font-mono mt-0.5">{m.cpu_usage}%</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-ink-1 mb-3">Recent Releases</h3>
              <div className="space-y-2">
                {selectedService.recent_deployments.map((d: any) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-card bg-surface border border-border flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="text-ink-1 font-mono font-medium">
                        {d.version} ({d.environment})
                      </div>
                      <div className="text-ink-2 mt-0.5">Deployed by {d.deployed_by}</div>
                    </div>
                    <Badge variant={d.risk_score > 0.5 ? 'critical' : 'ok'}>
                      Risk: {d.risk_score}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
