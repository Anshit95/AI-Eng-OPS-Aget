import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Hash,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { api, getCurrentUser } from '../services/api';
import { ActionRequest } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const ApprovalQueue: React.FC = () => {
  const [actions, setActions] = useState<ActionRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditChainValid, setAuditChainValid] = useState<boolean | null>(null);
  const [freezeStatus, setFreezeStatus] = useState<any>({ emergency_freeze_active: false });
  const [freezeReason, setFreezeReason] = useState<string>('Emergency cluster-wide deployment freeze');
  const [dryRunPreviews, setDryRunPreviews] = useState<Record<number, any>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const user = getCurrentUser();

  const isAdmin = user?.role === 'Administrator';
  const isEngineerOrAdmin = user?.role === 'Administrator' || user?.role === 'Engineer';

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [actData, freezeData, auditData] = await Promise.all([
        api.getActions(),
        api.getFreezeStatus(),
        api.getAuditStream(20).catch(() => ({ records: [], chain_valid: null })),
      ]);
      setActions(actData);
      setFreezeStatus(freezeData);
      setAuditLogs(auditData.records || []);
      setAuditChainValid(
        typeof auditData.chain_valid === 'boolean' ? auditData.chain_valid : null
      );
    } catch (e: any) {
      setError(e.message || 'Failed to load approval queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleToggleFreeze = async () => {
    if (!isAdmin) {
      alert('Permission Denied: Only Administrators can toggle the global Emergency Freeze Killswitch.');
      return;
    }
    try {
      const nextState = !freezeStatus.emergency_freeze_active;
      const res = await api.toggleEmergencyFreeze(nextState, freezeReason);
      showToast(res.message);
      loadData();
    } catch (e: any) {
      alert('Killswitch error: ' + e.message);
    }
  };

  const handleApprove = async (id: number, approved: boolean) => {
    try {
      await api.approveAction(id, approved);
      showToast(approved ? `Action #${id} approved` : `Action #${id} rejected`);
      loadData();
    } catch (e: any) {
      alert('Approval error: ' + e.message);
    }
  };

  const handleExecute = async (id: number) => {
    try {
      const res = await api.executeAction(id);
      showToast(`Action #${id} executed & verified: ${res.status}`);
      loadData();
    } catch (e: any) {
      alert('Execution error: ' + e.message);
    }
  };

  const handleDryRun = async (id: number) => {
    try {
      const preview = await api.dryRunAction(id);
      setDryRunPreviews((prev) => ({ ...prev, [id]: preview }));
    } catch (e: any) {
      alert('Dry-run preview failed: ' + e.message);
    }
  };

  const statusVariant = (status: ActionRequest['status']): BadgeVariant =>
    status === 'VERIFIED'
      ? 'ok'
      : status === 'APPROVED'
      ? 'accent'
      : status === 'PENDING_APPROVAL'
      ? 'warning'
      : status === 'REJECTED' || status === 'FAILED'
      ? 'critical'
      : 'neutral';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval Queue & Governance"
        description="Human-in-the-loop remediation approvals, emergency freeze control, and hash-chained audit trail."
        meta={<Badge variant="accent">Role: {user?.role || 'Viewer'}</Badge>}
        actions={
          <Button
            variant="secondary"
            size="md"
            loading={loading}
            onClick={loadData}
            aria-label="Refresh approval queue"
          >
            {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
            <span>Refresh</span>
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}
      {loading && actions.length === 0 ? <PageSkeleton rows={3} /> : null}

      {toast && (
        <div
          role="status"
          className="p-4 rounded-card bg-semantic-ok-bg border border-semantic-ok-border text-semantic-ok text-xs font-medium flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>{toast}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-1 hover:bg-surface rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Emergency Freeze Killswitch */}
      <Card className="p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-ink-1">
                Emergency Deployment Freeze
              </h2>
              <Badge variant={freezeStatus.emergency_freeze_active ? 'critical' : 'ok'} dot>
                {freezeStatus.emergency_freeze_active ? 'Freeze active' : 'Normal (unfrozen)'}
              </Badge>
            </div>
            <p className="text-xs text-ink-2">
              Blocks all action proposals and executions across workers until lifted by an Administrator.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin ? (
              <>
                <label htmlFor="freeze-reason-input" className="sr-only">
                  Freeze justification
                </label>
                <input
                  id="freeze-reason-input"
                  type="text"
                  value={freezeReason}
                  onChange={(e) => setFreezeReason(e.target.value)}
                  placeholder="Freeze justification..."
                  className="px-3 py-2 rounded-card bg-surface border border-border text-xs text-ink-1 w-64 focus:outline-none focus:border-accent"
                />
                <Button
                  variant={freezeStatus.emergency_freeze_active ? 'primary' : 'danger'}
                  size="md"
                  onClick={handleToggleFreeze}
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {freezeStatus.emergency_freeze_active ? 'Lift freeze' : 'Activate freeze'}
                  </span>
                </Button>
              </>
            ) : (
              <div className="text-xs text-semantic-warning flex items-center gap-1.5 font-medium">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                <span>Administrator role required</span>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Action Requests Queue */}
      <section aria-label="Action approval requests" className="space-y-4">
        <h2 className="text-base font-semibold text-ink-1">
          Proposed Remediation Actions ({actions.length})
        </h2>

        {actions.length === 0 && (
          <EmptyState
            title="No action requests in queue"
            description="Proposed rollbacks, restarts, and security mitigations appear here for review."
          />
        )}

        {actions.map((act) => (
          <Card key={act.id} className="p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <Badge variant={statusVariant(act.status)}>{act.status}</Badge>
                <span className="text-sm font-semibold text-ink-1 font-mono">{act.action_type}</span>
                <span className="text-xs text-ink-2 font-mono">→ {act.target_resource}</span>
              </div>

              <div className="text-xs text-ink-2 tabular-nums">
                Requested by <span className="font-mono text-ink-1">{act.requested_by_email}</span> ·{' '}
                {new Date(act.created_at).toLocaleTimeString()}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-card bg-sidebar border border-border text-xs">
              <div>
                <div className="font-medium text-ink-2 mb-1">Payload Parameters</div>
                <div className="font-mono text-ink-1 break-all">{JSON.stringify(act.parameters)}</div>
              </div>
              <div>
                <div className="font-medium text-ink-2 mb-1">Governance Verification</div>
                <div>
                  {act.approved_by_email ? (
                    <span className="text-semantic-ok font-medium">
                      Signed off by <span className="font-mono">{act.approved_by_email}</span>
                    </span>
                  ) : (
                    <span className="text-semantic-warning font-medium">
                      Awaiting independent Administrator approval
                    </span>
                  )}
                </div>
              </div>
            </div>

            {act.verification_result && (
              <div className="p-4 rounded-card bg-semantic-ok-bg border border-semantic-ok-border space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-semantic-ok">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Post-Action Telemetry Verification Passed</span>
                </div>
                <div className="text-xs text-ink-1 font-mono tabular-nums">
                  Health Check: <strong>{act.verification_result.health_check_status || 'HEALTHY'}</strong>
                  {act.verification_result.metrics_observed && (
                    <span className="ml-3 text-ink-2">
                      · Error Rate: {act.verification_result.metrics_observed.error_rate_post}% · p99:{' '}
                      {act.verification_result.metrics_observed.latency_p99_post_ms}ms
                    </span>
                  )}
                </div>
              </div>
            )}

            {dryRunPreviews[act.id] && (
              <div className="p-4 rounded-card bg-semantic-info-bg border border-semantic-info-border text-xs space-y-1">
                <div className="text-semantic-info font-semibold">
                  Dry-Run Blast Radius &amp; Reversibility Preview
                </div>
                <div className="text-ink-1 font-mono">
                  Reversible: {String(dryRunPreviews[act.id].reversible)} · Idempotent:{' '}
                  {String(dryRunPreviews[act.id].idempotent)} · Downstream Impact:{' '}
                  {(dryRunPreviews[act.id].blast_radius_downstream_services || []).join(', ') ||
                    'None detected'}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-border">
              <Button variant="secondary" size="sm" onClick={() => handleDryRun(act.id)}>
                Dry-run preview
              </Button>

              {act.status === 'PENDING_APPROVAL' && (
                <>
                  {isAdmin ? (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => handleApprove(act.id, false)}>
                        <XCircle className="w-3.5 h-3.5 text-semantic-critical" aria-hidden="true" />
                        <span>Reject</span>
                      </Button>
                      <Button variant="primary" size="sm" onClick={() => handleApprove(act.id, true)}>
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Approve action</span>
                      </Button>
                    </>
                  ) : (
                    <span className="text-xs text-semantic-warning flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Requires Administrator role to approve</span>
                    </span>
                  )}
                </>
              )}

              {act.status === 'APPROVED' && isEngineerOrAdmin && (
                <Button variant="primary" size="sm" onClick={() => handleExecute(act.id)}>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Execute &amp; verify</span>
                </Button>
              )}
            </div>
          </Card>
        ))}
      </section>

      {/* Immutable Audit Stream */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-ink-3" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink-1">
              SHA-256 Hash-Chained Audit Log
            </h2>
          </div>
          {auditChainValid !== null && (
            <Badge variant={auditChainValid ? 'ok' : 'critical'}>
              {auditChainValid ? 'Chain integrity verified' : 'Chain verification failed'}
            </Badge>
          )}
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-ink-2">
            Audit stream visible to Engineer, Security Analyst, and Administrator roles.
          </p>
        ) : (
          <div className="divide-y divide-border max-h-80 overflow-y-auto border border-border rounded-card">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 bg-surface text-xs flex flex-col md:flex-row md:items-center justify-between gap-2"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <span className="font-semibold text-ink-1">{log.action}</span>
                    <span className="text-ink-2">
                      on {log.resource_type}:{log.resource_id}
                    </span>
                    <span className="text-ink-3">by {log.user_email}</span>
                  </div>
                  <div className="text-xs font-mono text-ink-3 flex items-center gap-1.5">
                    <Hash className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-md">{log.hash}</span>
                  </div>
                </div>
                <div className="text-xs font-mono text-ink-3 whitespace-nowrap tabular-nums">
                  {new Date(log.timestamp).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
