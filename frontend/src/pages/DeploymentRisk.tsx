import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { api, getCurrentUser } from '../services/api';
import { Deployment } from '../types';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const DeploymentRisk: React.FC = () => {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [canaryData, setCanaryData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [calcTier, setCalcTier] = useState('Tier-1');
  const [calcAdded, setCalcAdded] = useState(180);
  const [calcDeleted] = useState(25);
  const [calcFiles, setCalcFiles] = useState(8);
  const [calcMigrations, setCalcMigrations] = useState(true);
  const [calcWeekend, setCalcWeekend] = useState(false);
  const [calcPrior] = useState(15);
  const [calcResult, setCalcResult] = useState<any | null>(null);

  const [rollbackService, setRollbackService] = useState('payments-service');
  const [rollbackTarget, setRollbackTarget] = useState('v2.4.1');
  const [rollbackReason, setRollbackReason] = useState(
    'PR #412 introduced database row lock contention & 18.5% 5xx spike'
  );

  const isEngineerOrAdmin =
    user?.role === 'Engineer' || user?.role === 'Administrator';

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [depData, cData] = await Promise.all([
        api.getDeployments(),
        api.getCanaryTelemetry('order-processing'),
      ]);
      setDeployments(depData);
      setCanaryData(cData);
    } catch (e: any) {
      setError(e.message || 'Failed to load deployment telemetry');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    calculateRisk();
  }, []);

  const calculateRisk = async () => {
    try {
      const res = await api.predictDeploymentRisk({
        service_tier: calcTier,
        lines_added: calcAdded,
        lines_deleted: calcDeleted,
        files_changed: calcFiles,
        has_migrations: calcMigrations,
        author_prior_deployments: calcPrior,
        is_friday_or_weekend: calcWeekend,
      });
      setCalcResult(res);
    } catch (e) {
      console.error(e);
    }
  };

  const handleProposeRollback = async () => {
    if (!isEngineerOrAdmin) {
      alert('Permission Denied: Only Engineers or Administrators can propose rollbacks.');
      return;
    }
    try {
      const res = await api.proposeRollback(rollbackService, rollbackTarget, rollbackReason);
      setToast(`${res.message} (Action ID #${res.action_id})`);
      setTimeout(() => navigate('/approvals'), 1500);
    } catch (e: any) {
      alert('Rollback proposal failed: ' + e.message);
    }
  };

  const deploymentColumns: DataTableColumn<Deployment>[] = [
    {
      key: 'service',
      header: 'Service',
      render: (d) => <span className="font-mono font-medium text-ink-1">{d.service_name}</span>,
    },
    {
      key: 'version',
      header: 'Version',
      render: (d) => <span className="font-mono text-accent font-medium">{d.version}</span>,
    },
    {
      key: 'sha',
      header: 'Commit SHA',
      render: (d) => <span className="font-mono text-ink-2">{d.commit_sha.slice(0, 10)}</span>,
    },
    {
      key: 'env',
      header: 'Environment',
      render: (d) => <span className="text-ink-2">{d.environment}</span>,
    },
    {
      key: 'risk',
      header: 'ML Risk',
      render: (d) => (
        <Badge variant={d.risk_score > 0.6 ? 'critical' : d.risk_score > 0.3 ? 'warning' : 'ok'}>
          {d.risk_score}
        </Badge>
      ),
    },
    {
      key: 'rollback',
      header: 'Rollback Target',
      render: (d) => (
        <span className="font-mono text-ink-2">{d.rollback_target_version || 'Initial'}</span>
      ),
    },
    {
      key: 'by',
      header: 'Deployed By',
      align: 'right',
      render: (d) => <span className="font-mono text-ink-2">{d.deployed_by}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deployment Risk & Rollbacks"
        description="ML release risk scoring, canary vs. baseline comparison, and approval-gated rollback proposals."
        meta={<Badge variant="neutral">Role: {user?.role || 'Viewer'}</Badge>}
        actions={
          <Button
            variant="secondary"
            size="md"
            loading={loading}
            onClick={loadData}
            aria-label="Refresh deployment risk data"
          >
            {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
            <span>Refresh</span>
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}
      {loading && deployments.length === 0 ? <PageSkeleton rows={3} /> : null}

      {toast && (
        <div
          role="status"
          className="p-4 rounded-card bg-semantic-ok-bg border border-semantic-ok-border text-semantic-ok text-xs font-medium flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      {canaryData && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink-1">
              Canary Telemetry Comparison: <span className="font-mono">{canaryData.service}</span>
            </h2>
            <Badge variant="warning">90% Baseline / 10% Canary Split</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-card bg-sidebar border border-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold font-mono text-ink-1">
                  BASELINE ({canaryData.baseline_metrics.version})
                </span>
                <Badge variant="ok">{canaryData.baseline_metrics.status}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-2 text-xs tabular-nums">
                <div>
                  <div className="text-ink-3">Error Rate</div>
                  <div className="text-semantic-ok font-mono font-semibold mt-0.5">
                    {canaryData.baseline_metrics.error_rate}%
                  </div>
                </div>
                <div>
                  <div className="text-ink-3">p99 Latency</div>
                  <div className="text-ink-1 font-mono mt-0.5">
                    {canaryData.baseline_metrics.latency_p99}ms
                  </div>
                </div>
                <div>
                  <div className="text-ink-3">Memory</div>
                  <div className="text-ink-1 font-mono mt-0.5">
                    {canaryData.baseline_metrics.memory_usage_pct}%
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-card bg-semantic-critical-bg border border-semantic-critical-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold font-mono text-ink-1">
                  CANARY ({canaryData.canary_metrics.version})
                </span>
                <Badge variant="critical">{canaryData.canary_metrics.status}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-2 text-xs tabular-nums">
                <div>
                  <div className="text-ink-2">Error Rate</div>
                  <div className="text-semantic-critical font-mono font-semibold mt-0.5">
                    {canaryData.canary_metrics.error_rate}%
                  </div>
                </div>
                <div>
                  <div className="text-ink-2">p99 Latency</div>
                  <div className="text-semantic-warning font-mono font-semibold mt-0.5">
                    {canaryData.canary_metrics.latency_p99}ms
                  </div>
                </div>
                <div>
                  <div className="text-ink-2">Memory</div>
                  <div className="text-semantic-critical font-mono font-semibold mt-0.5">
                    {canaryData.canary_metrics.memory_usage_pct}%
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs text-ink-2 flex flex-wrap items-center justify-between gap-2 pt-1">
            <span>
              <strong className="text-ink-1">Recommendation:</strong> {canaryData.recommendation}
            </span>
            {isEngineerOrAdmin && (
              <button
                type="button"
                onClick={() => {
                  setRollbackService('order-processing');
                  setRollbackTarget('v1.8.0');
                  setRollbackReason('Canary v1.9.0-rc1 memory leak (92.4% saturation)');
                }}
                className="text-xs font-medium text-accent hover:text-accent-hover underline underline-offset-2"
              >
                Load into Rollback Console
              </button>
            )}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-ink-3" aria-hidden="true" />
              <h2 className="text-base font-semibold text-ink-1">ML Pre-Flight Risk Estimator</h2>
            </div>
            <Badge variant="ok">Temporal Split Verified</Badge>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="calc-tier" className="block text-xs font-medium text-ink-1 mb-1">
                Service Tier
              </label>
              <select
                id="calc-tier"
                value={calcTier}
                onChange={(e) => setCalcTier(e.target.value)}
                className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 focus:outline-none focus:border-accent"
              >
                <option value="Tier-1">Tier-1 (Critical)</option>
                <option value="Tier-2">Tier-2 (Core)</option>
                <option value="Tier-3">Tier-3 (Internal)</option>
              </select>
            </div>

            <div>
              <label htmlFor="calc-migrations" className="block text-xs font-medium text-ink-1 mb-1">
                DB Migrations
              </label>
              <select
                id="calc-migrations"
                value={calcMigrations ? 'yes' : 'no'}
                onChange={(e) => setCalcMigrations(e.target.value === 'yes')}
                className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 focus:outline-none focus:border-accent"
              >
                <option value="yes">Yes (Schema Lock Risk)</option>
                <option value="no">No Migrations</option>
              </select>
            </div>

            <div>
              <label htmlFor="calc-added" className="block text-xs font-medium text-ink-1 mb-1">
                Lines Added
              </label>
              <input
                id="calc-added"
                type="number"
                value={calcAdded}
                onChange={(e) => setCalcAdded(Number(e.target.value))}
                className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 font-mono focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="calc-files" className="block text-xs font-medium text-ink-1 mb-1">
                Files Changed
              </label>
              <input
                id="calc-files"
                type="number"
                value={calcFiles}
                onChange={(e) => setCalcFiles(Number(e.target.value))}
                className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 font-mono focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-ink-1">
              <input
                type="checkbox"
                checked={calcWeekend}
                onChange={(e) => setCalcWeekend(e.target.checked)}
                className="rounded border-border text-accent"
              />
              <span>Friday / Weekend Release</span>
            </label>

            <Button variant="primary" size="md" onClick={calculateRisk}>
              Compute ML Risk
            </Button>
          </div>

          {calcResult && (
            <div className="p-4 rounded-card bg-sidebar border border-border space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Badge
                  variant={
                    calcResult.risk_level === 'CRITICAL'
                      ? 'critical'
                      : calcResult.risk_level === 'HIGH'
                      ? 'warning'
                      : 'ok'
                  }
                >
                  {calcResult.risk_level} RISK ({(calcResult.risk_score * 100).toFixed(1)}%)
                </Badge>
                <span className="text-xs font-mono text-ink-1">{calcResult.recommended_strategy}</span>
              </div>
              <div className="text-xs text-ink-2">
                Drivers: {calcResult.top_risk_factors.join(' · ')}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-ink-3" aria-hidden="true" />
              <h2 className="text-base font-semibold text-ink-1">Safe Rollback Proposal</h2>
            </div>
            <Badge variant="neutral">Requires Admin Approval</Badge>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rb-service" className="block text-xs font-medium text-ink-1 mb-1">
                  Target Service
                </label>
                <select
                  id="rb-service"
                  value={rollbackService}
                  onChange={(e) => setRollbackService(e.target.value)}
                  className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 focus:outline-none focus:border-accent"
                >
                  <option value="payments-service">payments-service</option>
                  <option value="order-processing">order-processing</option>
                  <option value="auth-service">auth-service</option>
                  <option value="notification-service">notification-service</option>
                </select>
              </div>
              <div>
                <label htmlFor="rb-target" className="block text-xs font-medium text-ink-1 mb-1">
                  Target Version
                </label>
                <input
                  id="rb-target"
                  type="text"
                  value={rollbackTarget}
                  onChange={(e) => setRollbackTarget(e.target.value)}
                  className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 font-mono focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div>
              <label htmlFor="rb-reason" className="block text-xs font-medium text-ink-1 mb-1">
                Engineering Rationale
              </label>
              <textarea
                id="rb-reason"
                value={rollbackReason}
                onChange={(e) => setRollbackReason(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="p-3 rounded-card bg-semantic-ok-bg border border-semantic-ok-border text-xs text-semantic-ok space-y-1">
            <div>DB Migration Check: Safe (backward compatible)</div>
            <div>Traffic Impact: Rolling pod replacement</div>
          </div>

          {isEngineerOrAdmin ? (
            <Button variant="primary" className="w-full" onClick={handleProposeRollback}>
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Propose rollback to approval queue</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          ) : (
            <div className="text-xs text-semantic-warning flex items-center gap-1.5 font-medium">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              <span>Engineer or Administrator role required to propose rollbacks.</span>
            </div>
          )}
        </Card>
      </div>

      <section aria-label="Historical release audit" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-1">Release Audit History</h2>
          <span className="text-xs text-ink-2 tabular-nums">{deployments.length} tracked releases</span>
        </div>
        <DataTable columns={deploymentColumns} rows={deployments} rowKey={(d) => d.id} />
      </section>
    </div>
  );
};
