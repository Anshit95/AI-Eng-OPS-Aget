import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { api, getCurrentUser } from '../services/api';
import { usePlan } from '../components/PlanContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

const ALL_FEATURES = [
  { key: 'dashboard', label: 'Dashboard & Overview', minPlan: 'Starter' },
  { key: 'incidents', label: 'Incidents & Triage', minPlan: 'Starter' },
  { key: 'knowledge_base', label: 'Knowledge Base & RAG', minPlan: 'Starter' },
  { key: 'ask_drishti', label: 'Ask Drishti Copilot', minPlan: 'Starter' },
  { key: 'reports', label: 'Reports & Postmortems', minPlan: 'Pro' },
  { key: 'deployment_risk', label: 'Deployment Risk & Rollbacks', minPlan: 'Pro' },
  { key: 'slack', label: 'Slack Approval Callbacks', minPlan: 'Pro' },
  { key: 'approval_queue', label: 'Approval Queue', minPlan: 'Pro' },
  { key: 'security_intelligence', label: 'Security Intelligence', minPlan: 'Business' },
  { key: 'audit_log', label: 'Cryptographic Audit Log', minPlan: 'Business' },
  { key: 'model_evaluation', label: 'Model Evaluation', minPlan: 'Business' },
];

export const PlanUsage: React.FC = () => {
  const user = getCurrentUser();
  const isAdmin = user?.role === 'Administrator';
  const { planState, loading, refreshPlan } = usePlan();
  const [switchingPlan, setSwitchingPlan] = useState<string | null>(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSwitchPlan = async (targetPlan: 'starter' | 'pro' | 'business') => {
    setSwitchingPlan(targetPlan);
    setError(null);
    setStatusMsg(null);
    try {
      await api.switchPlan(targetPlan);
      await refreshPlan();
      setStatusMsg(`Workspace plan switched to ${targetPlan.toUpperCase()}. Existing data and demo accounts remain intact.`);
    } catch (e: any) {
      setError(e.message || 'Failed to switch plan');
    } finally {
      setSwitchingPlan(null);
    }
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.resetDemoData();
      await refreshPlan();
      setStatusMsg(res.message || 'Demo data refreshed.');
    } catch (e: any) {
      setError(e.message || 'Failed to reset demo data');
    } finally {
      setResettingDemo(false);
    }
  };

  if (loading && !planState) {
    return <PageSkeleton rows={4} />;
  }

  if (!planState) {
    return <ErrorBanner message="Unable to load workspace plan details." onRetry={refreshPlan} />;
  }

  const renderUsageRow = (label: string, used: number, limit: number | null) => {
    const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 10;
    const atLimit = limit !== null && used >= limit;
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-ink-1">{label}</span>
          <span className={`font-mono tabular-nums ${atLimit ? 'text-semantic-critical font-semibold' : 'text-ink-2'}`}>
            {used} / {limit ?? 'Unlimited'}
          </span>
        </div>
        <div className="w-full h-2 bg-subtle rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full ${
              atLimit ? 'bg-semantic-critical' : 'bg-accent'
            }`}
            style={{ width: `${limit === null ? 15 : pct}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plan & Workspace Usage"
        description="Active subscription tier, workspace monthly limits, and feature entitlements."
        meta={<Badge variant="accent">{planState.plan_name} Plan</Badge>}
        actions={
          <>
            <Link to="/pricing">
              <Button variant="secondary" size="md">Compare pricing</Button>
            </Link>
            <Button variant="secondary" size="md" loading={loading} onClick={refreshPlan}>
              {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
              <span>Refresh</span>
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={refreshPlan} />}
      {statusMsg && (
        <div
          role="status"
          className="p-3 rounded-card bg-semantic-ok-bg border border-semantic-ok-border text-semantic-ok text-xs font-medium"
        >
          {statusMsg}
        </div>
      )}

      {/* Usage Limits */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink-1">Monthly Workspace Quotas</h2>
          <span className="text-xs text-ink-2 tabular-nums">
            ${planState.price_monthly_usd}/user/mo (or ${planState.price_yearly_monthly_usd} billed yearly)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-1">
          {renderUsageRow('Human Users', planState.usage.users, planState.limits.users)}
          {renderUsageRow('Services', planState.usage.services, planState.limits.services)}
          {renderUsageRow(
            'AI Investigations (this month)',
            planState.usage.investigations_this_month,
            planState.limits.investigations_per_month
          )}
        </div>
      </Card>

      {/* Admin Demo Controls */}
      {isAdmin && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink-1">Administrator Plan Switcher</h2>
              <p className="text-xs text-ink-2 mt-0.5">
                Switch plans to test feature gating and quotas. Switching never deletes data or locks out demo users.
              </p>
            </div>
            {planState.demo_mode && <Badge variant="accent">Demo Mode</Badge>}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(['starter', 'pro', 'business'] as const).map((tier) => (
              <Button
                key={tier}
                variant={planState.plan === tier ? 'primary' : 'secondary'}
                size="sm"
                loading={switchingPlan === tier}
                onClick={() => handleSwitchPlan(tier)}
              >
                {tier.charAt(0).toUpperCase() + tier.slice(1)}
              </Button>
            ))}

            {planState.demo_mode && (
              <Button
                variant="secondary"
                size="sm"
                loading={resettingDemo}
                onClick={handleResetDemo}
                className="ml-auto"
              >
                {!resettingDemo && <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>Reset demo data</span>
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Feature Entitlements */}
      <Card className="p-6 space-y-4">
        <h2 className="text-base font-semibold text-ink-1">Feature Entitlements</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ALL_FEATURES.map((f) => {
            const unlocked = planState.features.includes(f.key);
            return (
              <div
                key={f.key}
                className="p-3 rounded-card bg-sidebar border border-border flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-medium text-ink-1">{f.label}</span>
                <Badge variant={unlocked ? 'ok' : 'neutral'}>
                  {unlocked ? 'Included' : `${f.minPlan}+`}
                </Badge>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
