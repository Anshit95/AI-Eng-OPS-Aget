import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const Integrations: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadIntegrations = () => {
    setLoading(true);
    setError(null);
    api
      .getIntegrations()
      .then((res) => setItems(res.integrations || []))
      .catch((e: any) => setError(e.message || 'Failed to load integration status'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadIntegrations();
  }, []);

  const statusVariant = (status: string): BadgeVariant =>
    status === 'connected' ? 'ok' : status === 'not configured' ? 'warning' : 'neutral';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations"
        description="Live configuration status for AI, telemetry, storage, notifications, and remediation connectors."
        actions={
          <Button variant="secondary" size="md" loading={loading} onClick={loadIntegrations}>
            {!loading && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
            <span>Refresh</span>
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadIntegrations} />}

      {loading && items.length === 0 ? (
        <PageSkeleton rows={4} />
      ) : items.length === 0 ? (
        <EmptyState title="No integrations reported" description="Retry to query integration health." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => (
            <Card key={item.id} className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-ink-3">{item.category}</div>
                  <h2 className="text-base font-semibold text-ink-1">{item.name}</h2>
                </div>
                <Badge variant={statusVariant(item.status)} dot>
                  {item.status}
                </Badge>
              </div>
              <p className="text-xs text-ink-2 leading-relaxed">{item.detail}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
