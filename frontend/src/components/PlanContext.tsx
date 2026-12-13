import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { api, getAuthToken } from '../services/api';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

export interface WorkspacePlanState {
  plan: 'starter' | 'pro' | 'business';
  plan_name: string;
  price_monthly_usd: number;
  price_yearly_monthly_usd: number;
  limits: {
    users: number | null;
    services: number | null;
    investigations_per_month: number;
  };
  usage: {
    users: number;
    services: number;
    investigations_this_month: number;
  };
  features: string[];
  demo_mode: boolean;
}

interface PlanContextValue {
  planState: WorkspacePlanState | null;
  loading: boolean;
  refreshPlan: () => Promise<void>;
  hasFeature: (feature: string) => boolean;
}

const PlanContext = createContext<PlanContextValue>({
  planState: null,
  loading: false,
  refreshPlan: async () => {},
  hasFeature: () => true,
});

export const PlanProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [planState, setPlanState] = useState<WorkspacePlanState | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshPlan = useCallback(async () => {
    if (!getAuthToken()) {
      setPlanState(null);
      return;
    }
    setLoading(true);
    try {
      const data = await api.getCurrentPlan();
      setPlanState(data);
    } catch {
      // keep previous state on transient failure
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshPlan();
  }, [refreshPlan]);

  const hasFeature = useCallback(
    (feature: string) => {
      if (!planState) return true;
      return planState.features.includes(feature);
    },
    [planState]
  );

  return (
    <PlanContext.Provider value={{ planState, loading, refreshPlan, hasFeature }}>
      {children}
    </PlanContext.Provider>
  );
};

export const usePlan = () => useContext(PlanContext);

const FEATURE_META: Record<string, { label: string; minPlan: 'Pro' | 'Business' }> = {
  reports: { label: 'Reports & Postmortems', minPlan: 'Pro' },
  deployment_risk: { label: 'Deployment Risk & Canary Rollbacks', minPlan: 'Pro' },
  approval_queue: { label: 'Approval Queue', minPlan: 'Pro' },
  slack: { label: 'Slack Approvals', minPlan: 'Pro' },
  security_intelligence: { label: 'Security Intelligence', minPlan: 'Business' },
  audit_log: { label: 'Cryptographic Audit Log', minPlan: 'Business' },
  model_evaluation: { label: 'Model Evaluation', minPlan: 'Business' },
};

export const PlanGate: React.FC<{ feature: string; children: React.ReactNode }> = ({
  feature,
  children,
}) => {
  const { planState, hasFeature } = usePlan();
  if (!planState || hasFeature(feature)) {
    return <>{children}</>;
  }

  const meta = FEATURE_META[feature] || { label: feature, minPlan: 'Pro' };

  return (
    <Card className="p-8 max-w-xl mx-auto text-center space-y-4">
      <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-card bg-subtle text-ink-2">
        <Lock className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <div className="flex justify-center">
          <Badge variant="warning">Requires {meta.minPlan} plan</Badge>
        </div>
        <h1 className="text-xl font-semibold text-ink-1 pt-2">{meta.label} is locked</h1>
        <p className="text-sm text-ink-2">
          Your workspace is currently on the <strong>{planState.plan_name}</strong> plan. Upgrade to{' '}
          <strong>{meta.minPlan}</strong> to unlock {meta.label}.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2.5 pt-2">
        <Link to="/plan">
          <Button variant="primary" size="md">
            View Plan &amp; Usage
          </Button>
        </Link>
        <Link to="/pricing">
          <Button variant="secondary" size="md">
            Compare Pricing
          </Button>
        </Link>
      </div>
    </Card>
  );
};
