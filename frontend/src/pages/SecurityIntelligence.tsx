import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Key,
  Lock,
  RefreshCw,
  ShieldAlert,
  UserX,
  X,
} from 'lucide-react';
import { api, getCurrentUser } from '../services/api';
import { IAMEvent, SecurityFinding } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const SecurityIntelligence: React.FC = () => {
  const user = getCurrentUser();
  const [findings, setFindings] = useState<SecurityFinding[]>([]);
  const [iamEvents, setIamEvents] = useState<IAMEvent[]>([]);
  const [threatGraph, setThreatGraph] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [selectedCVE, setSelectedCVE] = useState<SecurityFinding | null>(null);
  const [triageNotes, setTriageNotes] = useState<string>('');
  const [triageStatus, setTriageStatus] = useState<string>('TRIAGED');

  const isSecOpsOrAdmin =
    user?.role === 'Security Analyst' || user?.role === 'Administrator';

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [fData, iamData, graphData] = await Promise.all([
        api.getSecurityFindings(),
        api.getIAMEvents(false),
        api.getThreatGraph(),
      ]);
      setFindings(fData);
      setIamEvents(iamData);
      setThreatGraph(graphData);
    } catch (e: any) {
      setError(e.message || 'Failed to load security intelligence');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleQuarantine = async (serviceSlug: string) => {
    if (!isSecOpsOrAdmin) {
      alert(
        'Permission Denied: Only Security Analysts and Administrators can quarantine production workloads.'
      );
      return;
    }
    try {
      const res = await api.quarantineWorkload(
        serviceSlug,
        'Zero-day runtime vulnerability CVE-2024-21626 detected in container runtime.'
      );
      setActionMessage(res.message);
      loadData();
      setTimeout(() => setActionMessage(null), 6000);
    } catch (e: any) {
      alert('Quarantine error: ' + e.message);
    }
  };

  const handleRevokeIAM = async (principal: string) => {
    if (!isSecOpsOrAdmin) {
      alert(
        'Permission Denied: Only Security Analysts and Administrators can revoke IAM credentials.'
      );
      return;
    }
    try {
      const res = await api.revokeIdentity(
        principal,
        'Suspicious cross-region AssumeRole event originating from untrusted external IP.'
      );
      setActionMessage(res.message);
      loadData();
      setTimeout(() => setActionMessage(null), 6000);
    } catch (e: any) {
      alert('Revocation error: ' + e.message);
    }
  };

  const submitTriage = async () => {
    if (!selectedCVE) return;
    try {
      await api.triageCVE(
        selectedCVE.cve_id,
        triageStatus,
        triageNotes || 'Triage verified by SecOps analyst',
        false
      );
      setSelectedCVE(null);
      setActionMessage(`Triage submitted for ${selectedCVE.cve_id}: ${triageStatus}`);
      loadData();
      setTimeout(() => setActionMessage(null), 5000);
    } catch (e: any) {
      alert('Triage error: ' + e.message);
    }
  };

  const severityVariant = (sev: SecurityFinding['severity']): BadgeVariant =>
    sev === 'CRITICAL' ? 'critical' : sev === 'HIGH' ? 'warning' : 'neutral';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security Intelligence"
        description="Dependency vulnerability findings, IAM event forensics, and workload containment controls."
        meta={<Badge variant="neutral">Role: {user?.role || 'Viewer'}</Badge>}
        actions={
          <Button
            variant="secondary"
            size="md"
            loading={loading}
            onClick={loadData}
            aria-label="Refresh security findings"
          >
            {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
            <span>Refresh</span>
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}
      {loading && findings.length === 0 ? <PageSkeleton rows={3} /> : null}

      {actionMessage && (
        <div
          role="status"
          className="p-4 rounded-card bg-semantic-ok-bg border border-semantic-ok-border text-semantic-ok text-xs font-medium flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>{actionMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-surface"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!isSecOpsOrAdmin && (
        <Card className="p-4 bg-semantic-warning-bg border-semantic-warning-border text-semantic-warning text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>
            Signed in as <strong>{user?.role || 'Viewer'}</strong>. Remediation actions (workload quarantine,
            credential revocation, CVE triage) require <strong>Security Analyst</strong> or{' '}
            <strong>Administrator</strong> privileges.
          </span>
        </Card>
      )}

      {/* Attack Path Summary */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink-1">Attack Path &amp; Blast Radius</h2>
          <span className="text-xs font-mono text-ink-2 tabular-nums">
            {threatGraph?.total_nodes || 0} entities · {threatGraph?.total_edges || 0} correlated vectors
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-card bg-sidebar border border-border space-y-2 flex flex-col justify-between">
            <div className="space-y-1.5">
              <Badge variant="critical">1. Identity Vector</Badge>
              <div className="text-xs font-semibold text-ink-1 font-mono pt-1">
                service-deployer@nexatech.internal
              </div>
              <div className="text-xs text-ink-2 font-mono">Source IP: 198.51.100.24 (External)</div>
              <p className="text-xs text-ink-2">
                Cross-region IAM AssumeRole on <span className="font-mono text-ink-1">ProductionDeployerRole</span>{' '}
                outside VPC boundary.
              </p>
            </div>
            {isSecOpsOrAdmin && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => handleRevokeIAM('service-deployer@nexatech.internal')}
                className="w-full mt-2"
              >
                <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Revoke identity tokens</span>
              </Button>
            )}
          </div>

          <div className="p-4 rounded-card bg-sidebar border border-border space-y-2 flex flex-col justify-between">
            <div className="space-y-1.5">
              <Badge variant="warning">2. Vulnerable Runtime</Badge>
              <div className="text-xs font-semibold text-ink-1 font-mono pt-1">
                auth-service (runc v1.1.11)
              </div>
              <div className="text-xs text-ink-2 font-mono">CVE-2024-21626 (CVSS 8.6)</div>
              <p className="text-xs text-ink-2">
                Container escape via leaked descriptor in <span className="font-mono text-ink-1">/proc/self/fd</span>.
              </p>
            </div>
            {isSecOpsOrAdmin && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleQuarantine('auth-service')}
                className="w-full mt-2"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Quarantine workload</span>
              </Button>
            )}
          </div>

          <div className="p-4 rounded-card bg-sidebar border border-border space-y-2 flex flex-col justify-between">
            <div className="space-y-1.5">
              <Badge variant="accent">3. Blast Radius</Badge>
              <div className="text-xs font-semibold text-ink-1 pt-1">Payments &amp; Token Mesh</div>
              <div className="text-xs text-semantic-critical font-medium tabular-nums">
                Tier-1 services exposed: 2
              </div>
              <p className="text-xs text-ink-2">
                Potential exposure of database credentials and token signing material.
              </p>
            </div>
            <div className="pt-2 text-xs text-semantic-ok flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Network egress filter active</span>
            </div>
          </div>
        </div>
      </Card>

      {/* CVE Findings */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink-1">
            Dependency Vulnerability Findings
          </h2>
          <span className="text-xs text-ink-2 tabular-nums">{findings.length} cataloged</span>
        </div>

        <div className="divide-y divide-border border border-border rounded-card">
          {findings.map((f) => (
            <div
              key={f.id}
              className="p-4 bg-surface flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant={severityVariant(f.severity)}>
                    {f.severity} (CVSS {f.cvss_score})
                  </Badge>
                  <span className="text-xs font-mono font-semibold text-ink-1">{f.cve_id}</span>
                  <span className="text-xs font-mono text-ink-2">Target: {f.service_name}</span>
                  {f.is_exploitable && <Badge variant="critical">Exploitable</Badge>}
                  <Badge variant="neutral">Status: {f.status}</Badge>
                </div>

                <div className="text-sm font-medium text-ink-1">{f.title}</div>
                {f.description && <p className="text-xs text-ink-2">{f.description}</p>}
                <div className="text-xs font-mono text-ink-3">
                  Package: <span className="text-ink-1">{f.package_name}</span> · Affected:{' '}
                  <span className="text-semantic-critical">{f.affected_version}</span> · Fixed:{' '}
                  <span className="text-semantic-ok">{f.fixed_version}</span>
                </div>
              </div>

              {isSecOpsOrAdmin && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedCVE(f);
                    setTriageStatus(f.status === 'OPEN' ? 'TRIAGED' : f.status);
                  }}
                >
                  Triage CVE
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* IAM Events */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-ink-3" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink-1">IAM Audit Events</h2>
          </div>
          <span className="text-xs text-ink-2 tabular-nums">{iamEvents.length} logged</span>
        </div>

        <div className="space-y-3">
          {iamEvents.map((ev) => (
            <div
              key={ev.id}
              className={`p-4 rounded-card border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                ev.is_suspicious
                  ? 'bg-semantic-critical-bg border-semantic-critical-border'
                  : 'bg-surface border-border'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  {ev.is_suspicious && <Badge variant="critical">Suspicious event</Badge>}
                  <span className="text-xs font-mono font-semibold text-ink-1">{ev.event_name}</span>
                  <span className="text-xs font-mono text-ink-2">
                    by {ev.service_account || ev.user_email}
                  </span>
                </div>
                <div className="text-xs font-mono text-ink-2">
                  Source IP:{' '}
                  <span className={ev.is_suspicious ? 'text-semantic-critical font-semibold' : 'text-ink-1'}>
                    {ev.source_ip}
                  </span>
                  {ev.is_suspicious && (
                    <span className="ml-2 text-semantic-critical font-sans">
                      (Untrusted source outside VPN range)
                    </span>
                  )}
                </div>
                {ev.details_json && (
                  <div className="text-xs font-mono text-ink-3 mt-1">Details: {ev.details_json}</div>
                )}
              </div>

              {ev.is_suspicious && isSecOpsOrAdmin && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => handleRevokeIAM(ev.service_account || ev.user_email || 'principal')}
                >
                  Revoke credentials
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* CVE Triage Modal */}
      {selectedCVE && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="triage-cve-heading"
          className="fixed inset-0 bg-ink-1/35 z-50 flex items-center justify-center p-4"
        >
          <Card elevated className="w-full max-w-lg p-6 space-y-4">
            <h3 id="triage-cve-heading" className="text-base font-semibold text-ink-1 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-accent" aria-hidden="true" />
              <span>Triage {selectedCVE.cve_id}</span>
            </h3>

            <div className="text-xs text-ink-2 space-y-1">
              <div>
                <strong className="text-ink-1">Service:</strong> {selectedCVE.service_name}
              </div>
              <div>
                <strong className="text-ink-1">Package:</strong> {selectedCVE.package_name} (
                {selectedCVE.affected_version} → {selectedCVE.fixed_version})
              </div>
              <div>
                <strong className="text-ink-1">Attack Vector:</strong> {selectedCVE.attack_vector}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="triage-status-select" className="block text-xs font-medium text-ink-1">
                Triage Status
              </label>
              <select
                id="triage-status-select"
                value={triageStatus}
                onChange={(e) => setTriageStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-card bg-surface border border-border text-sm text-ink-1 focus:outline-none focus:border-accent"
              >
                <option value="OPEN">OPEN (Investigating / Triaged)</option>
                <option value="RESOLVED">RESOLVED (Mitigated / Patched)</option>
                <option value="IGNORED">IGNORED (False Positive)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="triage-notes-input" className="block text-xs font-medium text-ink-1">
                Analyst Assessment Notes
              </label>
              <textarea
                id="triage-notes-input"
                value={triageNotes}
                onChange={(e) => setTriageNotes(e.target.value)}
                placeholder="Enter forensic notes or remediation plan..."
                rows={3}
                className="w-full px-3 py-2 rounded-card bg-surface border border-border text-sm text-ink-1 focus:outline-none focus:border-accent"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
              <Button variant="secondary" onClick={() => setSelectedCVE(null)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={submitTriage}>
                Confirm triage
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
