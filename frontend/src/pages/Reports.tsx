import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Investigation } from '../types';
import { FileText, Printer, Download, Sparkles, Save } from 'lucide-react';

export const Reports: React.FC = () => {
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [selected, setSelected] = useState<Investigation | null>(null);
  const [postmortem, setPostmortem] = useState<any | null>(null);
  const [markdownDraft, setMarkdownDraft] = useState<string>('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    api.getInvestigations()
      .then((data) => {
        setInvestigations(data);
        if (data.length > 0) setSelected(data[0]);
      })
      .catch(console.error);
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
      await api.editPostmortem(postmortem.postmortem_id, markdownDraft, 'Engineer postmortem edit');
      setStatusMsg('Engineer edits saved and recorded as feedback.');
    } catch (e: any) {
      alert('Failed to save edits: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const content = markdownDraft || `# Incident ${selected?.incident_number}\n\n${selected?.summary || ''}`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postmortem-${selected?.incident_number || 'incident'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-indigo-400" />
            Grounded Postmortems &amp; Investigation Reports
          </h1>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            Evidence-cited Markdown postmortems verified against tool outputs, editable with engineer feedback
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selected && (
            <button
              onClick={handleGeneratePostmortem}
              disabled={generating}
              className="flex items-center gap-2 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-mono transition disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {generating ? 'Generating...' : 'Generate Cited Markdown'}
            </button>
          )}
          <button
            onClick={handleDownloadMarkdown}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-mono transition"
          >
            <Download className="w-4 h-4" /> Export .md
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-mono transition"
          >
            <Printer className="w-4 h-4" /> Print PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Report Selector */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-2">Available Investigations</div>
          {investigations.map((inv) => (
            <div
              key={inv.id}
              onClick={() => { setSelected(inv); setPostmortem(null); setMarkdownDraft(''); setStatusMsg(null); }}
              className={`p-3 rounded-xl border cursor-pointer transition text-xs font-mono ${
                selected?.id === inv.id ? 'bg-indigo-600/20 border-indigo-500/40 text-white' : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="font-bold">{inv.incident_number} ({inv.service_name})</div>
              <div className="text-[10px] text-slate-500 mt-1">{new Date(inv.created_at).toLocaleDateString()}</div>
            </div>
          ))}
        </div>

        {/* Selected Report Document Viewer */}
        {selected && (
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-8 space-y-6 shadow-2xl">
            <div className="border-b border-slate-800 pb-4">
              <div className="text-xs font-mono text-indigo-400 uppercase">Incident Postmortem Report</div>
              <h2 className="text-xl font-bold text-white mt-1">Incident {selected.incident_number}: {selected.service_name}</h2>
              <div className="text-xs font-mono text-slate-400 mt-1">
                Mode: {selected.execution_mode || 'DETERMINISTIC_FALLBACK'} • Calibrated Confidence: {(selected.confidence_score * 100).toFixed(0)}%
              </div>
            </div>

            {postmortem && (
              <div className="space-y-3 p-4 rounded-xl bg-slate-950 border border-indigo-500/30">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className={postmortem.verifier_passed ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                    Verifier: {postmortem.verifier_passed ? 'ALL SENTENCES EVIDENCE-GROUNDED' : `Unsupported rate ${(postmortem.unsupported_claim_rate * 100).toFixed(0)}%`}
                  </span>
                  <button
                    onClick={handleSaveEdits}
                    disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Edits as Feedback
                  </button>
                </div>
                {statusMsg && <div className="text-xs font-mono text-emerald-400">{statusMsg}</div>}
                <textarea
                  value={markdownDraft}
                  onChange={(e) => setMarkdownDraft(e.target.value)}
                  rows={12}
                  className="w-full p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-300 font-mono uppercase tracking-wider">1. Executive Summary</h3>
              <p className="text-xs text-slate-300 leading-relaxed font-sans p-4 rounded-xl bg-slate-950 border border-slate-800">
                {selected.summary}
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-300 font-mono uppercase tracking-wider">2. Root Cause Analysis</h3>
              <div className="space-y-3">
                {selected.root_cause_hypotheses.map((h, i) => (
                  <div key={i} className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                    <div className="font-bold text-white mb-1">Rank #{h.rank}: {h.title}</div>
                    <div className="text-slate-400 font-sans mb-2">{h.description}</div>
                    {h.evidence_ids && (
                      <div className="text-[11px] text-indigo-300 font-mono">
                        Cited evidence_ids: {h.evidence_ids.join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-300 font-mono uppercase tracking-wider">3. Supporting Evidence Records</h3>
              <div className="space-y-2 text-xs font-mono">
                {selected.evidence_citations.map((c, i) => (
                  <div key={i} className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex justify-between gap-4">
                    <span className="text-indigo-400 font-bold whitespace-nowrap">[{c.evidence_id || c.source_type}]</span>
                    <span className="text-slate-300 truncate">{c.finding}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
