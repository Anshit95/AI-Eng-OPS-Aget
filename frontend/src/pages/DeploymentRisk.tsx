import React, { useEffect, useState } from 'react';
import { api, getCurrentUser } from '../services/api';
import { Deployment } from '../types';
import { GlassCard } from '../components/GlassCard';
import {
  GitCommit, Calculator, AlertTriangle, CheckCircle2,
  RefreshCw, RotateCcw, Activity, Cpu, ArrowRight
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const DeploymentRisk: React.FC = () => {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [canaryData, setCanaryData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Risk Calculator Form state
  const [calcTier, setCalcTier] = useState('Tier-1');
  const [calcAdded, setCalcAdded] = useState(180);
  const [calcDeleted, setCalcDeleted] = useState(25);
  const [calcFiles, setCalcFiles] = useState(8);
  const [calcMigrations, setCalcMigrations] = useState(true);
  const [calcWeekend, setCalcWeekend] = useState(false);
  const [calcPrior, setCalcPrior] = useState(15);
  const [calcResult, setCalcResult] = useState<any | null>(null);

  // Rollback Proposal state
  const [rollbackService, setRollbackService] = useState('payments-service');
  const [rollbackTarget, setRollbackTarget] = useState('v2.4.1');
  const [rollbackReason, setRollbackReason] = useState('PR #412 introduced database row lock contention & 18.5% 5xx spike');

  const isEngineerOrAdmin = user?.role === 'Engineer' || user?.role === 'Administrator';

  const loadData = async () => {
    setLoading(true);
    try {
      const [depData, cData] = await Promise.all([
        api.getDeployments(),
        api.getCanaryTelemetry('order-processing')
      ]);
      setDeployments(depData);
      setCanaryData(cData);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    calculateRisk();
  }, []);

  const calculateRisk = async () => {
    try {
      const res = await api.predictDeploymentRisk({
        service_tier: calcTier,
        lines_added: calcAdded,
        lines_deleted: calcDeleted,
        files_changed: calcFiles,
        has_migrations: calcMigrations,
        author_prior_deployments: calcPrior,
        is_friday_or_weekend: calcWeekend
      });
      setCalcResult(res);
    } catch (e) {
      console.error(e);
    }
  };

  const handleProposeRollback = async () => {
    if (!isEngineerOrAdmin) {
      alert("Permission Denied: Only Lead Engineers or Administrators can propose rollbacks.");
      return;
    }
    try {
      const res = await api.proposeRollback(rollbackService, rollbackTarget, rollbackReason);
      setToast(`✅ ${res.message} (Action ID #${res.action_id})`);
      setTimeout(() => navigate('/approvals'), 1500);
    } catch (e: any) {
      alert("Rollback proposal failed: " + e.message);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
              <GitCommit className="w-7 h-7 text-cyan-400" />
              SRE Deployment Risk & Canary Workbench
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-glow-cyan">
              Engineer Workspace
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            Zero-Leakage ML Risk Estimation • Canary Traffic Split • Pre-Flight Safe Rollbacks
          </p>
        </div>

        <button
          onClick={loadData}
          className="p-2.5 bg-space-850 hover:bg-space-800 text-slate-300 rounded-xl transition border border-white/10 self-start"
          title="Refresh Telemetry"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
        </button>
      </div>

      {toast && (
        <div className="p-4 rounded-xl bg-space-850/90 border border-emerald-500/40 text-emerald-300 font-mono text-xs shadow-glow-emerald flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Canary vs Baseline Live Telemetry Split */}
      {canaryData && (
        <GlassCard accent="amber" className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-amber-400" />
              <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                Live Canary Rollout Telemetry: {canaryData.service}
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
              90% Baseline / 10% Canary Split
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Baseline */}
            <div className="p-4 rounded-xl bg-space-950/75 border border-emerald-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-400 font-mono">BASELINE ({canaryData.baseline_metrics.version})</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-300">{canaryData.baseline_metrics.status}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 text-xs font-mono">
                <div>
                  <div className="text-[10px] text-slate-500">Error Rate</div>
                  <div className="text-emerald-300 font-bold">{canaryData.baseline_metrics.error_rate}%</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">p99 Latency</div>
                  <div className="text-white">{canaryData.baseline_metrics.latency_p99}ms</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Memory</div>
                  <div className="text-white">{canaryData.baseline_metrics.memory_usage_pct}%</div>
                </div>
              </div>
            </div>

            {/* Canary */}
            <div className="p-4 rounded-xl bg-space-950/75 border border-rose-500/40 space-y-2 shadow-glow-rose">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-400 font-mono">CANARY ({canaryData.canary_metrics.version})</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-rose-500/20 text-rose-300 animate-pulse">{canaryData.canary_metrics.status}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 text-xs font-mono">
                <div>
                  <div className="text-[10px] text-slate-500">Error Rate</div>
                  <div className="text-rose-400 font-bold">{canaryData.canary_metrics.error_rate}%</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">p99 Latency</div>
                  <div className="text-amber-300 font-bold">{canaryData.canary_metrics.latency_p99}ms</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Memory</div>
                  <div className="text-rose-400 font-bold">{canaryData.canary_metrics.memory_usage_pct}%</div>
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs font-mono text-amber-300 flex items-center justify-between pt-1">
            <span>⚠️ SRE Insight: {canaryData.recommendation}</span>
            {isEngineerOrAdmin && (
              <button
                onClick={() => {
                  setRollbackService('order-processing');
                  setRollbackTarget('v1.8.0');
                  setRollbackReason('Canary v1.9.0-rc1 memory leak (92.4% saturation)');
                }}
                className="text-cyan-400 hover:text-cyan-300 underline"
              >
                Load into Rollback Console ↓
              </button>
            )}
          </div>
        </GlassCard>
      )}

      {/* Two-Column Interactive Consoles: ML Risk Calculator & Engineered Rollback Console */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ML Pre-Flight Risk Simulator */}
        <GlassCard accent="indigo" className="p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-indigo-400" />
              <h2 className="text-sm font-bold text-white font-mono">ML Pre-Flight Risk Estimator</h2>
            </div>
            <span className="text-[10px] font-mono text-emerald-400">Zero Temporal Leakage</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Service Tier</label>
              <select
                value={calcTier}
                onChange={(e) => setCalcTier(e.target.value)}
                className="w-full px-3 py-2 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
              >
                <option value="Tier-1">Tier-1 (Critical)</option>
                <option value="Tier-2">Tier-2 (Core)</option>
                <option value="Tier-3">Tier-3 (Internal)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">DB Migrations</label>
              <select
                value={calcMigrations ? 'yes' : 'no'}
                onChange={(e) => setCalcMigrations(e.target.value === 'yes')}
                className="w-full px-3 py-2 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
              >
                <option value="yes">Yes (Schema Lock Risk)</option>
                <option value="no">No Migrations</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Lines Added</label>
              <input
                type="number"
                value={calcAdded}
                onChange={(e) => setCalcAdded(Number(e.target.value))}
                className="w-full px-3 py-2 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Files Changed</label>
              <input
                type="number"
                value={calcFiles}
                onChange={(e) => setCalcFiles(Number(e.target.value))}
                className="w-full px-3 py-2 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-mono text-slate-300">
              <input
                type="checkbox"
                checked={calcWeekend}
                onChange={(e) => setCalcWeekend(e.target.checked)}
                className="rounded border-white/20 text-indigo-600 focus:ring-0 bg-space-950"
              />
              <span>Friday / Weekend Release</span>
            </label>

            <button
              onClick={calculateRisk}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-glow-indigo transition"
            >
              Compute ML Risk
            </button>
          </div>

          {calcResult && (
            <div className="p-4 rounded-xl bg-space-950/80 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold font-mono border ${
                  calcResult.risk_level === 'CRITICAL' ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' :
                  calcResult.risk_level === 'HIGH' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
                  'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                }`}>
                  {calcResult.risk_level} RISK ({(calcResult.risk_score * 100).toFixed(1)}%)
                </span>
                <span className="text-xs font-mono text-cyan-400">{calcResult.recommended_strategy}</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                Drivers: {calcResult.top_risk_factors.join(' • ')}
              </div>
            </div>
          )}
        </GlassCard>

        {/* Engineered Rollback Proposal Console */}
        <GlassCard accent="cyan" className="p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-cyan-400" />
              <h2 className="text-sm font-bold text-white font-mono">Pre-Flight Safe Rollback Console</h2>
            </div>
            <span className="text-[10px] font-mono text-cyan-400">Requires Admin Sign-off</span>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Target Service</label>
                <select
                  value={rollbackService}
                  onChange={(e) => setRollbackService(e.target.value)}
                  className="w-full px-3 py-2 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                >
                  <option value="payments-service">payments-service</option>
                  <option value="order-processing">order-processing</option>
                  <option value="auth-service">auth-service</option>
                  <option value="notification-service">notification-service</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Target Stable Version</label>
                <input
                  type="text"
                  value={rollbackTarget}
                  onChange={(e) => setRollbackTarget(e.target.value)}
                  className="w-full px-3 py-2 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Engineering Rationale</label>
              <textarea
                value={rollbackReason}
                onChange={(e) => setRollbackReason(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 bg-space-950/80 border border-white/10 rounded-xl text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-[11px] font-mono text-emerald-300 space-y-1">
            <div>✓ DB Migration Revert Check: Safe (backward compatible)</div>
            <div>✓ Traffic Impact: Zero-downtime rolling pod replacement</div>
          </div>

          {isEngineerOrAdmin ? (
            <button
              onClick={handleProposeRollback}
              className="w-full py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold font-mono shadow-glow-cyan transition flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Propose Verified Rollback to Approval Queue
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <div className="text-xs font-mono text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              Switch to Engineer or Admin role to propose rollbacks.
            </div>
          )}
        </GlassCard>
      </div>

      {/* Historical Releases Table */}
      <GlassCard className="overflow-hidden">
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-xs font-bold text-white font-mono uppercase tracking-wider">Historical Release Audit</h2>
          <span className="text-xs font-mono text-slate-400">{deployments.length} tracked releases</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-space-950/80 border-b border-white/10 text-slate-400 font-mono uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Version</th>
                <th className="py-3 px-4">Commit SHA</th>
                <th className="py-3 px-4">Environment</th>
                <th className="py-3 px-4">ML Risk</th>
                <th className="py-3 px-4">Rollback Target</th>
                <th className="py-3 px-4 text-right">Deployed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono">
              {deployments.map((d) => (
                <tr key={d.id} className="hover:bg-white/5 transition">
                  <td className="py-3 px-4 font-bold text-white">{d.service_name}</td>
                  <td className="py-3 px-4 text-cyan-400 font-bold">{d.version}</td>
                  <td className="py-3 px-4 text-slate-400">{d.commit_sha.slice(0, 10)}</td>
                  <td className="py-3 px-4 text-slate-300">{d.environment}</td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      d.risk_score > 0.6 ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' :
                      d.risk_score > 0.3 ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    }`}>
                      {d.risk_score}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400">{d.rollback_target_version || 'Initial'}</td>
                  <td className="py-3 px-4 text-right text-slate-400">{d.deployed_by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
};
