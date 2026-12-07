import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getCurrentUser } from '../services/api';
import { DashboardOverview } from '../types';
import { GlassCard } from '../components/GlassCard';
import {
  Activity, AlertOctagon, ShieldAlert, GitPullRequest,
  ArrowUpRight, RefreshCw, Bot, Shield, Lock, Terminal, Eye, CheckCircle2, Flame
} from 'lucide-react';

export const Overview: React.FC = () => {
  const user = getCurrentUser();
  const role = user?.role || 'Viewer';
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeWindow, setTimeWindow] = useState<'15m' | '1h' | '6h' | '24h'>('1h');

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const res = await api.getDashboardOverview();
      setData(res);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64 text-cyan-300 font-mono text-sm">
        <RefreshCw className="w-5 h-5 animate-spin mr-2 text-cyan-400" />
        Syncing live telemetry from NexaTech operational mesh...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 font-mono text-sm">
        Error loading overview: {error}
      </div>
    );
  }

  if (!data) return null;

  // Dynamic simulated latency bars reacting to timeWindow scrubber
  const telemetryBars = {
    '15m': [22, 28, 45, 88, 92, 95, 89, 78, 84, 91, 94, 86],
    '1h': [14, 16, 18, 22, 34, 65, 88, 92, 95, 91, 87, 89],
    '6h': [12, 13, 14, 12, 15, 18, 24, 40, 72, 89, 93, 88],
    '24h': [10, 12, 11, 14, 13, 12, 16, 20, 35, 68, 90, 86],
  }[timeWindow];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Role-Specific Hero Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-white neon-text-cyan">
              {role === 'Administrator' && 'Executive Cluster Command Overview'}
              {role === 'Security Analyst' && 'Security Posture & Threat Radar'}
              {role === 'Engineer' && 'SRE Reliability & Latency Workbench'}
              {role === 'Viewer' && 'Service Reliability Read-Only Overview'}
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            {role === 'Administrator' && 'Global Governance • Pending Approvals • Cryptographic Audit'}
            {role === 'Security Analyst' && 'CVE Exploitability • IAM Anomaly Hunting • Workload Isolation'}
            {role === 'Engineer' && 'Telemetry Scrubber • PR Regression Detection • Safe Rollbacks'}
            {role === 'Viewer' && 'Postmortem Digests • Service Health Overview • Read-Only Mode'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {role === 'Security Analyst' && (
            <Link
              to="/security"
              className="flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold shadow-glow-rose transition"
            >
              <Shield className="w-4 h-4" />
              Open Threat Hunting Room
            </Link>
          )}
          {role === 'Engineer' && (
            <Link
              to="/deployments"
              className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold shadow-glow-cyan transition"
            >
              <Terminal className="w-4 h-4" />
              Open Rollback Console
            </Link>
          )}
          {role === 'Administrator' && (
            <Link
              to="/approvals"
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-glow-indigo transition"
            >
              <Lock className="w-4 h-4" />
              Review Pending Approvals
            </Link>
          )}
          {role !== 'Viewer' && (
            <Link
              to="/investigation"
              className="flex items-center gap-2 px-4 py-2 bg-space-850 hover:bg-space-800 text-cyan-300 border border-cyan-500/30 rounded-xl text-xs font-semibold shadow-glow-cyan transition"
            >
              <Bot className="w-4 h-4" />
              AI Investigation
            </Link>
          )}
          <button
            onClick={fetchOverview}
            className="p-2.5 bg-space-850 hover:bg-space-800 text-slate-300 rounded-xl border border-white/10 transition"
            title="Refresh Telemetry"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Viewer Role Explicit Read-Only Notice */}
      {role === 'Viewer' && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-emerald-400" />
            <span>
              <strong>Read-Only Executive Observability Mode:</strong> Destructive mutations, rollbacks, and approvals are disabled for the Viewer role.
            </span>
          </div>
          <Link to="/reports" className="text-cyan-400 hover:underline font-semibold">View Postmortem Digests →</Link>
        </div>
      )}

      {/* KPI Metric Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <GlassCard accent="emerald" className="p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">Service Health</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{data.service_health ?? data.health_score}%</span>
            <span className="text-xs font-mono text-slate-400">service health</span>
          </div>
          <div className="mt-3 w-full bg-space-950 h-2 rounded-full overflow-hidden border border-white/5">
            <div
              className={`h-full rounded-full transition-all duration-700 ${
                data.health_score > 80 ? 'bg-emerald-400 shadow-glow-emerald' :
                data.health_score > 60 ? 'bg-amber-400' : 'bg-rose-500 shadow-glow-rose'
              }`}
              style={{ width: `${data.health_score}%` }}
            />
          </div>
          <div className="mt-2.5 text-[11px] font-mono text-slate-400 flex justify-between">
            <span>{data.services.healthy} healthy</span>
            <span className="text-rose-400 font-semibold">{data.services.critical} critical</span>
          </div>
        </GlassCard>

        <GlassCard accent="rose" className="p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">Active Incidents</span>
            <AlertOctagon className="w-4 h-4 text-rose-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{data.incidents.total_active}</span>
            <span className="text-xs font-mono text-rose-400">({data.incidents.p0} P0 Outages)</span>
          </div>
          <div className="mt-3.5 flex gap-1.5 text-[10px] font-mono">
            <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">P0: {data.incidents.p0}</span>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">P1: {data.incidents.p1}</span>
            <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">P2: {data.incidents.p2}</span>
          </div>
        </GlassCard>

        <GlassCard accent="amber" className="p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">Security Posture</span>
            <ShieldAlert className="w-4 h-4 text-amber-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{data.security.open_vulnerabilities}</span>
            <span className="text-xs font-mono text-amber-300">open CVEs</span>
          </div>
          <div className="mt-3.5 flex gap-2 text-[11px] font-mono">
            <span className="text-rose-400 font-bold">{data.security.critical_cves} Critical</span>
            <span className="text-slate-600">•</span>
            <span className="text-amber-300">{data.security.suspicious_iam_events} IAM Alerts</span>
          </div>
        </GlassCard>

        <GlassCard accent="cyan" className="p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">ML Deployment Risk</span>
            <GitPullRequest className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{data.deployments.avg_risk_score}</span>
            <span className="text-xs font-mono text-slate-400">/ 1.0 index</span>
          </div>
          <div className="mt-3.5 text-[11px] text-cyan-300 font-mono">
            Across {data.deployments.recent_count} recent releases
          </div>
        </GlassCard>
      </div>

      {/* Interactive Telemetry Scrubber Chart */}
      <GlassCard accent="cyan" className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider flex items-center gap-2">
              <Flame className="w-4 h-4 text-cyan-400" />
              Cluster Error & Latency Pressure Curve
            </h2>
            <p className="text-[11px] text-slate-400 font-mono">Interactive telemetry window scrubber</p>
          </div>
          <div className="flex items-center gap-1.5 bg-space-950/80 p-1 rounded-xl border border-white/10">
            {(['15m', '1h', '6h', '24h'] as const).map((w) => (
              <button
                key={w}
                onClick={() => setTimeWindow(w)}
                className={`px-3 py-1 rounded-lg text-xs font-mono transition ${
                  timeWindow === w
                    ? 'bg-cyan-600 text-white font-bold shadow-glow-cyan'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        <div className="h-32 flex items-end gap-2 pt-2">
          {telemetryBars.map((val, idx) => (
            <div key={idx} className="flex-1 flex flex-col items-center gap-1 group">
              <div className="w-full relative flex items-end justify-center h-24">
                <div
                  className={`w-full rounded-t-lg transition-all duration-500 ${
                    val > 75 ? 'bg-gradient-to-t from-rose-600/80 to-rose-400 shadow-glow-rose' :
                    val > 40 ? 'bg-gradient-to-t from-amber-600/80 to-amber-400' :
                    'bg-gradient-to-t from-cyan-600/70 to-cyan-400 shadow-glow-cyan'
                  }`}
                  style={{ height: `${val}%` }}
                />
              </div>
              <span className="text-[9px] font-mono text-slate-500 group-hover:text-cyan-300 transition">
                t-{telemetryBars.length - idx}
              </span>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Main Two-Column Layout: Microservices Health & Live Event Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <GlassCard accent="indigo" className="lg:col-span-2 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">NexaTech Microservices Mesh</h2>
              <p className="text-xs text-slate-400 font-mono">Live operational state correlated across telemetry & git</p>
            </div>
            <Link to="/services" className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
              View Catalog <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between p-4 rounded-xl bg-space-950/75 border border-rose-500/30 hover:border-rose-400/60 transition">
              <div className="flex items-center gap-3">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-ping"></span>
                <div>
                  <div className="text-xs font-bold text-white font-mono">payments-service (Tier-1)</div>
                  <div className="text-[11px] text-rose-300 font-mono">Active Outage: Error rate 18.5% post v2.4.2 deploy</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/40">CRITICAL</span>
                {role !== 'Viewer' && (
                  <Link to="/investigation" className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition shadow-glow-indigo">
                    Investigate
                  </Link>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-space-950/75 border border-amber-500/30 hover:border-amber-400/60 transition">
              <div className="flex items-center gap-3">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400"></span>
                <div>
                  <div className="text-xs font-bold text-white font-mono">auth-service (Tier-1)</div>
                  <div className="text-[11px] text-amber-300 font-mono">Security Advisory: CVE-2024-21626 in runc runtime</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40">DEGRADED</span>
                <Link to="/security" className="px-3 py-1 bg-space-850 hover:bg-space-800 text-cyan-300 border border-cyan-500/30 rounded-lg text-xs font-semibold transition">
                  Triage CVE
                </Link>
              </div>
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-space-950/75 border border-amber-500/30 hover:border-amber-400/60 transition">
              <div className="flex items-center gap-3">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400"></span>
                <div>
                  <div className="text-xs font-bold text-white font-mono">order-processing (Tier-2)</div>
                  <div className="text-[11px] text-amber-300 font-mono">Canary Memory Saturation (92% memory utilization)</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40">DEGRADED</span>
                <Link to="/deployments" className="px-3 py-1 bg-space-850 hover:bg-space-800 text-slate-200 border border-white/10 rounded-lg text-xs font-semibold transition">
                  Canary Split
                </Link>
              </div>
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-space-950/75 border border-white/10">
              <div className="flex items-center gap-3">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-glow-emerald"></span>
                <div>
                  <div className="text-xs font-bold text-white font-mono">notification-service (Tier-3)</div>
                  <div className="text-[11px] text-slate-400 font-mono">Baseline Nominal State (0.04% error rate)</div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">HEALTHY</span>
            </div>
          </div>
        </GlassCard>

        {/* Real-Time Operational Event Timeline */}
        <GlassCard accent="violet" className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">Live Event Stream</h2>
            <span className="text-[10px] font-mono text-cyan-400">Auto-correlated</span>
          </div>

          <div className="space-y-4">
            {data.recent_activity.map((ev) => (
              <div key={ev.id} className="relative pl-6 pb-2 border-l border-white/10 last:border-l-0">
                <div className={`absolute -left-1.5 top-0 h-3 w-3 rounded-full border-2 border-space-900 ${
                  ev.type === 'ALERT' ? 'bg-rose-500 shadow-glow-rose' :
                  ev.type === 'ACTION_EXECUTED' ? 'bg-emerald-400 shadow-glow-emerald' :
                  ev.type === 'INVESTIGATION_NOTE' ? 'bg-cyan-400 shadow-glow-cyan' : 'bg-slate-500'
                }`} />
                <div className="text-xs font-semibold text-slate-200">{ev.title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{ev.description}</div>
                <div className="text-[10px] font-mono text-slate-500 mt-1">{new Date(ev.timestamp).toLocaleTimeString()}</div>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>
    </div>
  );
};
