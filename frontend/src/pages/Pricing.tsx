import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { api, getAuthToken } from '../services/api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';
import { usePlan } from '../components/PlanContext';

export const Pricing: React.FC = () => {
  const [plans, setPlans] = useState<any[]>([]);
  const [billing, setBilling] = useState<'monthly' | 'yearly'>('monthly');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { planState } = usePlan();
  const isSignedIn = Boolean(getAuthToken());

  const loadPricing = () => {
    setLoading(true);
    setError(null);
    api
      .getPricing()
      .then((res) => setPlans(res.plans || []))
      .catch((e: any) => setError(e.message || 'Failed to load pricing catalog'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPricing();
  }, []);

  if (loading && plans.length === 0) {
    return <PageSkeleton rows={3} />;
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <PageHeader
        title="Pricing & Workspace Plans"
        description="Per-user monthly pricing for engineering teams of 5–30 people. No real payment processing is enabled in this build."
        actions={
          <div
            role="group"
            aria-label="Billing interval"
            className="inline-flex items-center bg-sidebar p-1 rounded-card border border-border"
          >
            <button
              type="button"
              aria-pressed={billing === 'monthly'}
              onClick={() => setBilling('monthly')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                billing === 'monthly'
                  ? 'bg-accent text-white dark:text-[#111318]'
                  : 'text-ink-2 hover:text-ink-1'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={billing === 'yearly'}
              onClick={() => setBilling('yearly')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                billing === 'yearly'
                  ? 'bg-accent text-white dark:text-[#111318]'
                  : 'text-ink-2 hover:text-ink-1'
              }`}
            >
              Yearly (save ~17%)
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadPricing} />}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plans.map((p) => {
          const price =
            billing === 'yearly' ? p.price_yearly_monthly_usd : p.price_monthly_usd;
          const isCurrent = planState?.plan === p.id;
          return (
            <Card
              key={p.id}
              className={`p-6 flex flex-col justify-between space-y-6 ${
                isCurrent ? 'border-accent' : ''
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-ink-1">{p.name}</h2>
                  {isCurrent && <Badge variant="accent">Current plan</Badge>}
                </div>

                <div>
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="text-3xl font-semibold text-ink-1">${price}</span>
                    <span className="text-xs text-ink-2">
                      / user / mo{billing === 'yearly' && price > 0 ? ' (billed yearly)' : ''}
                    </span>
                  </div>
                  <p className="text-xs text-ink-2 mt-2">{p.tagline}</p>
                </div>

                <div className="pt-3 border-t border-border space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink-2">Users</span>
                    <span className="font-mono font-medium text-ink-1">
                      {p.limits.users ?? 'Unlimited'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-2">Services</span>
                    <span className="font-mono font-medium text-ink-1">
                      {p.limits.services ?? 'Unlimited'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-2">AI investigations / mo</span>
                    <span className="font-mono font-medium text-ink-1">
                      {p.limits.investigations_per_month}
                    </span>
                  </div>
                </div>

                <ul className="pt-3 border-t border-border space-y-2 text-xs text-ink-1">
                  {(p.highlights || []).map((h: string) => (
                    <li key={h} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-semantic-ok mt-0.5 flex-shrink-0" aria-hidden="true" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                {isSignedIn ? (
                  <Link to="/plan" className="block">
                    <Button
                      variant={isCurrent ? 'secondary' : 'primary'}
                      className="w-full"
                    >
                      {isCurrent ? 'Manage current plan' : 'Switch in Plan & Usage'}
                    </Button>
                  </Link>
                ) : (
                  <Link to="/login" className="block">
                    <Button variant="primary" className="w-full">
                      Sign in to workspace
                    </Button>
                  </Link>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
