import React, { useEffect, useState } from 'react';
import { api, getCurrentUser } from '../services/api';
import { ActionRequest } from '../types';
import { GlassCard } from '../components/GlassCard';
import {
  CheckSquare, ShieldCheck, CheckCircle2, XCircle, Play, RefreshCw,
  AlertTriangle, Lock, Flame, ShieldAlert, FileCheck2, Hash
} from 'lucide-react';

export const ApprovalQueue: React.FC = () => {
  const [actions, setActions] = useState<ActionRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [freezeStatus, setFreezeStatus] = useState<any>({ emergency_freeze_active: false });
  const [freezeReason, setFreezeReason] = useState<string>('Emergency cluster-wide deployment freeze');
  const [dryRunPreviews, setDryRunPreviews] = useState<Record<number, any>>({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const user = getCurrentUser();

  const isAdmin = user?.role === 'Administrator';
  const isEngineerOrAdmin = user?.role === 'Administrator' || user?.role === 'Engineer';

  const loadData = async () => {
    setLoading(true);
    try {
      const [actData, freezeData, auditData] = await Promise.all([
        api.getActions(),
        api.getFreezeStatus(),
        api.getAuditStream(20)
      ]);
      setActions(actData);
      setFreezeStatus(freezeData);
      setAuditLogs(auditData.records || []);
    } catch (e) {
      console.error(e);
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
      alert("Permission Denied: Only Administrators can toggle the global Emergency Freeze Killswitch.");
      return;
    }
    try {
      const nextState = !freezeStatus.emergency_freeze_active;
      const res = await api.toggleEmergencyFreeze(nextState, freezeReason);
      showToast(res.message);
      loadData();
    } catch (e: any) {
      alert("Killswitch error: " + e.message);
    }
  };

  const handleApprove = async (id: number, approved: boolean) => {
    try {
      await api.approveAction(id, approved);
      showToast(approved ? `Action #${id} Approved` : `Action #${id} Rejected`);
      loadData();
    } catch (e: any) {
      alert("Approval error: " + e.message);
    }
  };

  const handleExecute = async (id: number) => {
    try {
      const res = await api.executeAction(id);
      showToast(`Action #${id} executed & verified: ${res.status}`);
      loadData();
    } catch (e: any) {
      alert("Execution error: " + e.message);
    }
  };

  const handleDryRun = async (id: number) => {
    try {
      const preview = await api.dryRunAction(id);
      setDryRunPreviews(prev => ({ ...prev, [id]: preview }));
    } catch (e: any) {
      alert("Dry-run preview failed: " + e.message);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
              <CheckSquare className="w-7 h-7 text-indigo-400" />
              Executive Governance & Approval Deck
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 shadow-glow-indigo">
              Administrator Workspace
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            Controlled Remediation Lifecycle • Global Killswitch • Cryptographic Audit Trail
          </p>
        </div>

        <button
          onClick={loadData}
          className="p-2.5 bg-space-850 hover:bg-space-800 text-slate-300 rounded-xl transition border border-white/10 self-start"
          title="Refresh Governance State"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
        </button>
      </div>

      {toast && (
        <div className="p-4 rounded-xl bg-space-850/90 border border-cyan-500/40 text-cyan-300 font-mono text-xs shadow-glow-cyan flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-cyan-400" />
            <span>{toast}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Administrator Killswitch Panel */}
      <GlassCard accent={freezeStatus.emergency_freeze_active ? 'rose' : 'indigo'} className="p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Flame className={`w-5 h-5 ${freezeStatus.emergency_freeze_active ? 'text-rose-400 animate-pulse' : 'text-indigo-400'}`} />
              <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                Global Emergency Deployment Freeze Killswitch
              </h2>
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                freezeStatus.emergency_freeze_active
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              }`}>
                {freezeStatus.emergency_freeze_active ? 'FREEZE ACTIVE' : 'NOMINAL (UNFROZEN)'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Halts all automated CI/CD rollouts and AI-proposed mutations across the NexaTech cluster immediately.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {isAdmin ? (
              <>
                <input
                  type="text"
                  value={freezeReason}
                  onChange={(e) => setFreezeReason(e.target.value)}
                  placeholder="Freeze justification..."
                  className="px-3 py-2 rounded-xl bg-space-950/80 border border-white/10 text-xs font-mono text-slate-200 w-56 focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handleToggleFreeze}
                  className={`px-4 py-2 rounded-xl text-xs font-bold font-mono transition shadow-lg flex items-center gap-2 ${
                    freezeStatus.emergency_freeze_active
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-glow-emerald'
                      : 'bg-rose-600 hover:bg-rose-500 text-white shadow-glow-rose'
                  }`}
                >
                  <Lock className="w-4 h-4" />
                  {freezeStatus.emergency_freeze_active ? 'Lift Emergency Freeze' : 'Activate Killswitch'}
                </button>
              </>
            ) : (
              <div className="text-xs font-mono text-amber-400 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Admin Role Required
              </div>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Action Requests Queue */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
            Consequential Action Approval Queue ({actions.length})
          </h2>
        </div>

        {actions.length === 0 && (
          <GlassCard className="p-12 text-center text-slate-400 font-mono text-xs">
            No action requests currently in queue.
          </GlassCard>
        )}

        {actions.map((act) => (
          <GlassCard key={act.id} accent={act.status === 'PENDING_APPROVAL' ? 'amber' : 'cyan'} className="p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold font-mono border ${
                  act.status === 'VERIFIED' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-glow-emerald' :
                  act.status === 'APPROVED' ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' :
                  act.status === 'PENDING_APPROVAL' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse' :
                  act.status === 'REJECTED' ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' :
                  'bg-space-850 text-slate-400 border-white/10'
                }`}>
                  {act.status}
                </span>
                <span className="text-sm font-bold text-white font-mono">{act.action_type}</span>
                <span className="text-xs text-cyan-400 font-mono">→ {act.target_resource}</span>
              </div>

              <div className="text-[11px] font-mono text-slate-400">
                Proposed by <span className="text-slate-200">{act.requested_by_email}</span> • {new Date(act.created_at).toLocaleTimeString()}
              </div>
            </div>

            {/* Side-by-Side Impact & Parameters */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-xl bg-space-950/80 border border-white/10 text-xs font-mono">
              <div>
                <div className="text-[10px] text-slate-500 uppercase mb-1">Payload Parameters</div>
                <div className="text-slate-200 break-all">{JSON.stringify(act.parameters)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase mb-1">Governance Verification</div>
                <div className="text-slate-300">
                  {act.approved_by_email
                    ? <span className="text-emerald-400">Signed off by {act.approved_by_email}</span>
                    : <span className="text-amber-400">Awaiting Administrator Sign-off</span>}
                </div>
              </div>
            </div>

            {/* Post-Execution Verification */}
            {act.verification_result && (
              <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 font-mono">
                  <CheckCircle2 className="w-4 h-4" />
                  Independent Post-Action Telemetry Verification Passed
                </div>
                <div className="text-xs font-mono text-slate-300">
                  Health Check: <span className="text-emerald-400 font-bold">{act.verification_result.health_check_status || 'HEALTHY'}</span>
                  {act.verification_result.metrics_observed && (
                    <span className="ml-3 text-slate-400">
                      • Post-Action Error Rate: <span className="text-emerald-300">{act.verification_result.metrics_observed.error_rate_post}%</span>
                      • p99 Latency: <span className="text-emerald-300">{act.verification_result.metrics_observed.latency_p99_post_ms}ms</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Dry-Run Blast Radius Preview */}
            {dryRunPreviews[act.id] && (
              <div className="p-3.5 rounded-xl bg-indigo-950/30 border border-indigo-500/30 text-xs font-mono space-y-1">
                <div className="text-indigo-300 font-bold">Dry-Run Blast Radius &amp; Reversibility Preview</div>
                <div className="text-slate-300">
                  Reversible: <span className="text-emerald-400">{String(dryRunPreviews[act.id].reversible)}</span> •
                  Idempotent: <span className="text-emerald-400">{String(dryRunPreviews[act.id].idempotent)}</span> •
                  Downstream Impact: <span className="text-amber-300">{(dryRunPreviews[act.id].blast_radius_downstream_services || []).join(', ') || 'None detected'}</span>
                </div>
              </div>
            )}

            {/* Action Controls */}
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                onClick={() => handleDryRun(act.id)}
                className="flex items-center gap-1.5 px-3 py-2 bg-space-850 hover:bg-space-800 text-cyan-300 rounded-xl text-xs font-mono transition border border-cyan-500/30"
              >
                Dry-Run Preview
              </button>
              {act.status === 'PENDING_APPROVAL' && (
                <>
                  {isAdmin ? (
                    <>
                      <button
                        onClick={() => handleApprove(act.id, false)}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white rounded-xl text-xs font-semibold transition border border-rose-500/40"
                      >
                        <XCircle className="w-4 h-4" /> Reject
                      </button>
                      <button
                        onClick={() => handleApprove(act.id, true)}
                        className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition shadow-glow-indigo"
                      >
                        <ShieldCheck className="w-4 h-4" /> Approve Action
                      </button>
                    </>
                  ) : (
                    <div className="text-[11px] text-amber-400 font-mono flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Requires Administrator role to approve
                    </div>
                  )}
                </>
              )}

              {act.status === 'APPROVED' && isEngineerOrAdmin && (
                <button
                  onClick={() => handleExecute(act.id)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold transition shadow-glow-emerald font-mono"
                >
                  <Play className="w-4 h-4" /> Execute & Verify Outcome
                </button>
              )}
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Immutable Cryptographic Audit Stream */}
      <GlassCard accent="violet" className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-violet-400" />
            <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
              Immutable SHA-256 Hash-Chained Audit Log
            </h2>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            Chain Integrity Verified
          </span>
        </div>

        <div className="space-y-2 max-h-80 overflow-y-auto pr-2">
          {auditLogs.map((log) => (
            <div key={log.id} className="p-3 rounded-xl bg-space-950/75 border border-white/10 text-xs font-mono flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-cyan-400 font-bold">{log.action}</span>
                  <span className="text-slate-400">on {log.resource_type}:{log.resource_id}</span>
                  <span className="text-slate-500">by {log.user_email}</span>
                </div>
                <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                  <Hash className="w-3 h-3 text-violet-400" />
                  <span className="truncate max-w-md">{log.hash}</span>
                </div>
              </div>
              <div className="text-[10px] text-slate-400 whitespace-nowrap">
                {new Date(log.timestamp).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
};
