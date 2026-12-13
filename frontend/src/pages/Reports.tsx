import React, { useEffect, useState } from 'react';
import { Download, Printer, Save, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { Investigation } from '../types';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';
import { Stat } from '../components/ui/Stat';

export const Reports: React.FC = () => {
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [valueReport, setValueReport] = useState<any | null>(null);
  const [selected, setSelected] = useState<Investigation | null>(null);
  const [postmortem, setPostmortem] = useState<any | null>(null);
  const [markdownDraft, setMarkdownDraft] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadInvestigations = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getInvestigations(),
      api.getValueReport().catch(() => null),
    ])
      .then(([data, valData]) => {
        setInvestigations(data);
        setValueReport(valData);
        if (data.length > 0 && !selected) setSelected(data[0]);
      })
      .catch((e: any) => setError(e.message || 'Failed to load investigations'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadInvestigations();
  }, []);

  const handleGeneratePostmortem = async () => {
    if (!selected) return;
    setGenerating(true);
    setStatusMsg(null);
    try {
      const res = await api.generatePostmortem(selected.incident_id);
      setPostmortem(res);
      setMarkdownDraft(res.markdown_content || '');
    } catch (e: any) {
      alert('Postmortem generation failed: ' + e.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!postmortem?.postmortem_id) return;
    setSaving(true);
    try {
      await api.editPostmortem(
        postmortem.postmortem_id,
        markdownDraft,
        'Engineer postmortem edit'
      );
      setStatusMsg('Engineer edits saved and recorded as feedback.');
    } catch (e: any) {
      alert('Failed to save edits: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const content =
      markdownDraft || `# Incident ${selected?.incident_number}\n\n${selected?.summary || ''}`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postmortem-${selected?.incident_number || 'incident'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Postmortems & Investigation Reports"
        description="Evidence-cited Markdown postmortems verified against tool outputs and editable with engineer feedback."
        actions={
          <>
            {selected && (
              <Button
                variant="primary"
                size="md"
                loading={generating}
                onClick={handleGeneratePostmortem}
              >
                {!generating && <Sparkles className="w-4 h-4" aria-hidden="true" />}
                <span>{generating ? 'Generating...' : 'Generate cited markdown'}</span>
              </Button>
            )}
            <Button variant="secondary" size="md" onClick={handleDownloadMarkdown}>
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Export .md</span>
            </Button>
            <Button variant="secondary" size="md" onClick={() => window.print()}>
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Print</span>
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadInvestigations} />}
      {loading && investigations.length === 0 ? <PageSkeleton rows={4} /> : null}

      {valueReport && (
        <section aria-label="Operational value report" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink-1">
              Operational Value Report (MTTD &amp; MTTR)
            </h2>
            <Badge variant="neutral">
              {valueReport.is_simulated ? 'Calculated from simulated timestamps' : 'Live telemetry'}
            </Badge>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat
              label="Mean Time to Diagnosis (MTTD)"
              value={
                valueReport.mttd_minutes !== null ? `${valueReport.mttd_minutes} min` : 'No data'
              }
              meta={`${valueReport.investigated_incidents}/${valueReport.total_incidents} investigated`}
            />
            <Stat
              label="Mean Time to Resolve (MTTR)"
              value={
                valueReport.mttr_minutes !== null ? `${valueReport.mttr_minutes} min` : 'No resolved'
              }
              meta={`${valueReport.resolved_incidents} resolved`}
            />
            <Stat
              label="Verified Remediations"
              value={valueReport.verified_remediations}
              meta="post-action checked"
            />
            <Stat
              label="Data Source"
              value={valueReport.is_simulated ? 'Simulator' : 'Live'}
              meta="from stored records"
            />
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-4 space-y-2 h-fit">
          <h2 className="text-sm font-semibold text-ink-1 px-1 pb-2 border-b border-border">
            Available Investigations
          </h2>
          {investigations.length === 0 && (
            <p className="text-xs text-ink-2 py-4 text-center">No investigations recorded yet.</p>
          )}
          <div className="space-y-1.5 pt-1">
            {investigations.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() => {
                  setSelected(inv);
                  setPostmortem(null);
                  setMarkdownDraft('');
                  setStatusMsg(null);
                }}
                className={`w-full text-left p-3 rounded-card border transition-colors text-xs ${
                  selected?.id === inv.id
                    ? 'bg-accent-tint border-[#C7D7EB] text-ink-1'
                    : 'bg-surface border-border text-ink-2 hover:bg-sidebar hover:text-ink-1'
                }`}
              >
                <div className="font-mono font-semibold text-ink-1">
                  {inv.incident_number} ({inv.service_name})
                </div>
                <div className="text-xs font-mono text-ink-3 mt-1 tabular-nums">
                  {new Date(inv.created_at).toLocaleDateString()}
                </div>
              </button>
            ))}
          </div>
        </Card>

        {selected ? (
          <Card className="lg:col-span-2 p-6 sm:p-8 space-y-6">
            <div className="border-b border-border pb-4">
              <div className="text-xs font-medium text-accent">Incident Postmortem Report</div>
              <h2 className="text-xl font-semibold text-ink-1 mt-1">
                Incident {selected.incident_number}: {selected.service_name}
              </h2>
              <div className="text-xs font-mono text-ink-2 mt-1 tabular-nums">
                Mode: {selected.execution_mode || 'DETERMINISTIC_FALLBACK'} · Calibrated
                Confidence: {(selected.confidence_score * 100).toFixed(0)}%
              </div>
            </div>

            {postmortem && (
              <div className="space-y-3 p-4 rounded-card bg-sidebar border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <Badge variant={postmortem.verifier_passed ? 'ok' : 'warning'}>
                    {postmortem.verifier_passed
                      ? 'All sentences evidence-grounded'
                      : `Unsupported rate ${(postmortem.unsupported_claim_rate * 100).toFixed(0)}%`}
                  </Badge>
                  <Button variant="primary" size="sm" onClick={handleSaveEdits} disabled={saving}>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{saving ? 'Saving...' : 'Save edits as feedback'}</span>
                  </Button>
                </div>
                {statusMsg && (
                  <div className="text-xs text-semantic-ok font-medium">{statusMsg}</div>
                )}
                <label htmlFor="postmortem-markdown-editor" className="sr-only">
                  Postmortem Markdown Draft
                </label>
                <textarea
                  id="postmortem-markdown-editor"
                  value={markdownDraft}
                  onChange={(e) => setMarkdownDraft(e.target.value)}
                  rows={12}
                  className="w-full p-3 rounded-card bg-surface border border-border text-xs font-mono text-ink-1 focus:outline-none focus:border-accent"
                />
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-ink-1">1. Executive Summary</h3>
              <p className="text-sm text-ink-1 leading-relaxed p-4 rounded-card bg-sidebar border border-border">
                {selected.summary}
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-ink-1">2. Root Cause Analysis</h3>
              <div className="space-y-3">
                {selected.root_cause_hypotheses.map((h, i) => (
                  <div key={i} className="p-4 rounded-card bg-sidebar border border-border text-xs">
                    <div className="font-semibold text-ink-1 mb-1">
                      Rank #{h.rank}: {h.title}
                    </div>
                    <p className="text-ink-2 mb-2">{h.description}</p>
                    {h.evidence_ids && (
                      <div className="text-xs text-accent font-mono">
                        Cited evidence_ids: {h.evidence_ids.join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-ink-1">3. Supporting Evidence Records</h3>
              <div className="space-y-2 text-xs">
                {selected.evidence_citations.map((c, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-card bg-sidebar border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <span className="font-mono text-accent font-semibold whitespace-nowrap">
                      [{c.evidence_id || c.source_type}]
                    </span>
                    <span className="text-ink-1 truncate">{c.finding}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        ) : (
          <div className="lg:col-span-2">
            <EmptyState
              title="Select an investigation"
              description="Choose an investigation from the left panel to view or export its postmortem."
            />
          </div>
        )}
      </div>
    </div>
  );
};
