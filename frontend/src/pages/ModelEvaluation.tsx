import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { api } from '../services/api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const ModelEvaluation: React.FC = () => {
  const [info, setInfo] = useState<any | null>(null);
  const [evalRuns, setEvalRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningSuite, setRunningSuite] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [mlData, runsData] = await Promise.all([
        api.getMLInfo(),
        api.getEvaluationRuns(),
      ]);
      setInfo(mlData);
      setEvalRuns(runsData);
    } catch (e: any) {
      setError(e.message || 'Failed to load model evaluation data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const triggerEvaluationSuite = async () => {
    setRunningSuite(true);
    try {
      await api.runEvaluationSuite();
      await loadData();
    } catch (e: any) {
      alert('Evaluation failed: ' + e.message);
    } finally {
      setRunningSuite(false);
    }
  };

  const runColumns: DataTableColumn<any>[] = [
    {
      key: 'suite',
      header: 'Suite',
      render: (r) => <span className="font-mono font-medium text-ink-1">{r.suite_name}</span>,
    },
    {
      key: 'scenario',
      header: 'Scenario',
      render: (r) => <span className="font-mono text-ink-2">{r.ground_truth_scenario}</span>,
    },
    {
      key: 'outcome',
      header: 'Outcome',
      render: (r) => (
        <Badge variant={r.passed ? 'ok' : 'critical'}>{r.passed ? 'PASSED' : 'FAILED'}</Badge>
      ),
    },
    {
      key: 'accuracy',
      header: 'Accuracy',
      render: (r) => (
        <span className="font-mono text-ink-1 tabular-nums">
          {r.accuracy ? `${(r.accuracy * 100).toFixed(1)}%` : 'N/A'}
        </span>
      ),
    },
    {
      key: 'f1',
      header: 'F1 Score',
      render: (r) => (
        <span className="font-mono text-ink-1 tabular-nums">
          {r.f1 ? `${(r.f1 * 100).toFixed(1)}%` : 'N/A'}
        </span>
      ),
    },
    {
      key: 'ts',
      header: 'Timestamp',
      align: 'right',
      render: (r) => (
        <span className="font-mono text-ink-3 tabular-nums">
          {new Date(r.created_at).toLocaleTimeString()}
        </span>
      ),
    },
  ];

  const renderModelCard = (title: string, subtitle: string, metrics: any) => (
    <Card className="p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
        <Badge variant="ok">Loaded</Badge>
      </div>
      <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
        <div className="p-3 rounded-card bg-sidebar border border-border">
          <div className="text-ink-3">Precision</div>
          <div className="font-mono font-semibold text-ink-1 mt-0.5">
            {metrics?.precision ?? 'N/A'}
          </div>
        </div>
        <div className="p-3 rounded-card bg-sidebar border border-border">
          <div className="text-ink-3">Recall</div>
          <div className="font-mono font-semibold text-ink-1 mt-0.5">
            {metrics?.recall ?? 'N/A'}
          </div>
        </div>
        <div className="p-3 rounded-card bg-sidebar border border-border">
          <div className="text-ink-3">F1 Score</div>
          <div className="font-mono font-semibold text-accent mt-0.5">{metrics?.f1 ?? 'N/A'}</div>
        </div>
        <div className="p-3 rounded-card bg-sidebar border border-border">
          <div className="text-ink-3">Accuracy</div>
          <div className="font-mono font-semibold text-ink-1 mt-0.5">
            {metrics?.accuracy ?? 'N/A'}
          </div>
        </div>
      </div>
      <p className="text-xs text-ink-2">{subtitle}</p>
    </Card>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Model Evaluation & Benchmarks"
        description="Measured precision, recall, F1, and accuracy across operational ML models and evaluation suites."
        actions={
          <Button
            variant="primary"
            size="md"
            loading={runningSuite}
            onClick={triggerEvaluationSuite}
          >
            {!runningSuite && <Play className="w-4 h-4" aria-hidden="true" />}
            <span>{runningSuite ? 'Running benchmark...' : 'Run evaluation suite'}</span>
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}
      {loading && !info ? <PageSkeleton rows={3} /> : null}

      {info && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {renderModelCard(
            'Isolation Forest Anomaly',
            '6-dimensional telemetry vector with Z-score thresholding.',
            info.models.anomaly_detector.metrics
          )}
          {renderModelCard(
            'Random Forest Severity (P0–P3)',
            'Multi-class P0, P1, P2, P3 severity classification.',
            info.models.severity_predictor.metrics
          )}
          {renderModelCard(
            'Gradient Boosting Deploy Risk',
            'Pre-deployment features only (zero temporal leakage).',
            info.models.deployment_risk.metrics
          )}
        </div>
      )}

      <section aria-label="Evaluation run history" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-1">Evaluation Run History</h2>
          <span className="text-xs text-ink-2 tabular-nums">{evalRuns.length} runs recorded</span>
        </div>
        <DataTable columns={runColumns} rows={evalRuns} rowKey={(r) => r.id} />
      </section>
    </div>
  );
};
