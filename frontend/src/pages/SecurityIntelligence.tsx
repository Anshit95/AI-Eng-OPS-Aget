import React, { useEffect, useState } from 'react';
import { api, getCurrentUser } from '../services/api';
import { SecurityFinding, IAMEvent } from '../types';
import { GlassCard } from '../components/GlassCard';
import {
  Shield, ShieldAlert, Key, RefreshCw, CheckCircle2,
  AlertTriangle, Lock, Radio, Terminal, ExternalLink, Zap, Flame, UserX
} from 'lucide-react';

export const SecurityIntelligence: React.FC = () => {
  const user = getCurrentUser();
  const [findings, setFindings] = useState<SecurityFinding[]>([]);
  const [iamEvents, setIamEvents] = useState<IAMEvent[]>([]);
  const [threatGraph, setThreatGraph] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Triage state
  const [selectedCVE, setSelectedCVE] = useState<SecurityFinding | null>(null);
  const [triageNotes, setTriageNotes] = useState<string>('');
  const [triageStatus, setTriageStatus] = useState<string>('TRIAGED');

  const isSecOpsOrAdmin = user?.role === 'Security Analyst' || user?.role === 'Administrator';

  const loadData = async () => {
    setLoading(true);
    try {
      const [fData, iamData, graphData] = await Promise.all([
        api.getSecurityFindings(),
        api.getIAMEvents(false),
        api.getThreatGraph()
      ]);
      setFindings(fData);
      setIamEvents(iamData);
      setThreatGraph(graphData);
    } catch (e: any) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleQuarantine = async (serviceSlug: string) => {
    if (!isSecOpsOrAdmin) {
      alert("Permission Denied: Only Security Analysts and Administrators can quarantine production workloads.");
      return;
    }
    try {
      const res = await api.quarantineWorkload(
        serviceSlug,
        "Zero-day runtime vulnerability CVE-2024-21626 detected in container runtime."
      );
      setActionMessage(`✅ ${res.message}`);
      loadData();
      setTimeout(() => setActionMessage(null), 6000);
    } catch (e: any) {
      alert("Quarantine error: " + e.message);
    }
  };

  const handleRevokeIAM = async (principal: string) => {
    if (!isSecOpsOrAdmin) {
      alert("Permission Denied: Only Security Analysts and Administrators can revoke IAM credentials.");
      return;
    }
    try {
      const res = await api.revokeIdentity(
        principal,
        "Suspicious cross-region AssumeRole event originating from untrusted external IP."
      );
      setActionMessage(`🛡️ ${res.message}`);
      loadData();
      setTimeout(() => setActionMessage(null), 6000);
    } catch (e: any) {
      alert("Revocation error: " + e.message);
    }
  };

  const submitTriage = async () => {
    if (!selectedCVE) return;
    try {
      await api.triageCVE(selectedCVE.cve_id, triageStatus, triageNotes || "Triage verified by SecOps analyst", false);
      setSelectedCVE(null);
      setActionMessage(`✅ Triage submitted for ${selectedCVE.cve_id}: ${triageStatus}`);
      loadData();
      setTimeout(() => setActionMessage(null), 5000);
    } catch (e: any) {
      alert("Triage error: " + e.message);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Top Banner / Role Notice */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
              <Shield className="w-7 h-7 text-rose-400" />
              SOC Threat Hunting & Intelligence Room
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-glow-rose">
              SecOps Workspace
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            Vulnerability Blast Radius • IAM Attack Vector Forensics • Container Isolation
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadData}
            className="p-2.5 bg-space-850 hover:bg-space-800 text-slate-300 rounded-xl transition border border-white/10"
            title="Refresh Security Telemetry"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Action Notification Toast */}
      {actionMessage && (
        <div className="p-4 rounded-xl bg-space-850/90 border border-emerald-500/40 text-emerald-300 font-mono text-xs shadow-glow-emerald animate-fade-in flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span>{actionMessage}</span>
          </div>
          <button onClick={() => setActionMessage(null)} className="text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Security Analyst Role Capability Warning if not SecOps */}
      {!isSecOpsOrAdmin && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-mono flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>
            You are logged in as <strong>{user?.role || 'Viewer'}</strong>. Threat containment actions (pod quarantine, credential revocation, CVE triage) require <strong>Security Analyst</strong> or <strong>Administrator</strong> privileges. Switch roles in the sidebar to test remediation controls.
          </span>
        </div>
      )}

      {/* Interactive Threat Graph & Attack Vector Visualizer */}
      <GlassCard accent="rose" className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-rose-400 animate-pulse" />
            <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
              Autonomous Attack Path & Blast Radius Graph
            </h2>
          </div>
          <span className="text-[11px] font-mono text-cyan-400">
            {threatGraph?.total_nodes || 0} Entities Correlated • {threatGraph?.total_edges || 0} Attack Vectors
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Node: Threat Actor */}
          <div className="p-4 rounded-xl bg-space-950/80 border border-rose-500/30 space-y-2">
            <div className="text-[10px] font-mono uppercase text-rose-400 font-bold flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
              1. Identity Threat Vector
            </div>
            <div className="text-xs font-bold text-white font-mono">service-deployer@nexatech.internal</div>
            <div className="text-[11px] text-slate-400 font-mono">
              Source IP: <span className="text-rose-300">198.51.100.24</span> (External untrusted)
            </div>
            <div className="text-[10px] text-slate-400">
              Anomalous cross-region IAM AssumeRole on <span className="text-white font-mono">ProductionDeployerRole</span> outside VPC boundary.
            </div>
            {isSecOpsOrAdmin && (
              <button
                onClick={() => handleRevokeIAM("service-deployer@nexatech.internal")}
                className="mt-2 w-full py-1.5 px-3 rounded-lg text-xs font-semibold bg-rose-600/30 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/40 transition shadow-glow-rose flex items-center justify-center gap-1.5"
              >
                <UserX className="w-3.5 h-3.5" /> Revoke Identity Tokens
              </button>
            )}
          </div>

          {/* Node: Target Container & Vulnerability */}
          <div className="p-4 rounded-xl bg-space-950/80 border border-amber-500/30 space-y-2">
            <div className="text-[10px] font-mono uppercase text-amber-400 font-bold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              2. Vulnerable Runtime
            </div>
            <div className="text-xs font-bold text-white font-mono">auth-service (runc v1.1.11)</div>
            <div className="text-[11px] text-slate-400 font-mono">
              CVE: <span className="text-amber-300 font-bold">CVE-2024-21626</span> (CVSS 8.6)
            </div>
            <div className="text-[10px] text-slate-400">
              Container escape vulnerability via file descriptor leak in <span className="text-white font-mono">/proc/self/fd</span> allowing host filesystem overwrite.
            </div>
            {isSecOpsOrAdmin && (
              <button
                onClick={() => handleQuarantine("auth-service")}
                className="mt-2 w-full py-1.5 px-3 rounded-lg text-xs font-semibold bg-amber-600/30 hover:bg-amber-600 text-amber-200 hover:text-white border border-amber-500/40 transition shadow-glow-amber flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" /> Quarantine Workload
              </button>
            )}
          </div>

          {/* Node: Cluster Blast Radius */}
          <div className="p-4 rounded-xl bg-space-950/80 border border-indigo-500/30 space-y-2">
            <div className="text-[10px] font-mono uppercase text-indigo-400 font-bold flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-indigo-400" />
              3. Blast Radius Assessment
            </div>
            <div className="text-xs font-bold text-white font-mono">Payments & Token Mesh</div>
            <div className="text-[11px] text-slate-400 font-mono">
              Tier-1 Services at Risk: <span className="text-rose-400 font-bold">2</span>
            </div>
            <div className="text-[10px] text-slate-400">
              Correlated breach could grant host-level access to PostgreSQL connection secrets and transaction signing keys.
            </div>
            <div className="pt-2 text-[10px] font-mono text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Network Egress Filter Enforced
            </div>
          </div>
        </div>
      </GlassCard>

      {/* CVE Catalog with Triage Action Desk */}
      <GlassCard accent="cyan" className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-rose-400" />
            <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
              Active Dependency Vulnerability Matrix
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-400">{findings.length} findings cataloged</span>
        </div>

        <div className="space-y-3">
          {findings.map((f) => (
            <div
              key={f.id}
              className="p-4 rounded-xl bg-space-950/70 border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4 transition hover:border-cyan-500/30"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono border ${
                    f.severity === 'CRITICAL' ? 'bg-rose-500/20 text-rose-400 border-rose-500/40' : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                  }`}>
                    {f.severity} (CVSS {f.cvss_score})
                  </span>
                  <span className="text-xs font-mono font-bold text-white">{f.cve_id}</span>
                  <span className="text-xs font-mono text-cyan-400">Target: {f.service_name}</span>
                  {f.is_exploitable && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-rose-500 text-white font-bold animate-pulse">
                      EXPLOITABLE IN WILD
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-space-850 text-slate-300 border border-white/10">
                    Status: {f.status}
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-200 mt-1">{f.title}</div>
                <p className="text-xs text-slate-400 font-sans">{f.description}</p>
                <div className="text-[11px] font-mono text-slate-500">
                  Package: <span className="text-slate-300">{f.package_name}</span> • Affected: <span className="text-rose-400">{f.affected_version}</span> • Fixed: <span className="text-emerald-400">{f.fixed_version}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {isSecOpsOrAdmin && (
                  <button
                    onClick={() => {
                      setSelectedCVE(f);
                      setTriageStatus(f.status === 'OPEN' ? 'TRIAGED' : f.status);
                    }}
                    className="px-3 py-1.5 bg-space-850 hover:bg-space-800 text-cyan-300 rounded-xl text-xs font-semibold border border-cyan-500/30 transition shadow-glow-cyan"
                  >
                    Triage CVE →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* IAM Audit Trail & Anomalous Access */}
      <GlassCard accent="violet" className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Key className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
              IAM Privilege Escalation Audit Stream
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-400">{iamEvents.length} events logged</span>
        </div>

        <div className="space-y-3">
          {iamEvents.map((ev) => (
            <div
              key={ev.id}
              className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                ev.is_suspicious ? 'bg-rose-950/20 border-rose-500/40 shadow-glow-rose' : 'bg-space-950/70 border-white/10'
              }`}
            >
              <div>
                <div className="flex items-center gap-3 mb-1">
                  {ev.is_suspicious && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-rose-500 text-white animate-pulse">
                      SUSPICIOUS IDENTITY EVENT
                    </span>
                  )}
                  <span className="text-xs font-mono font-bold text-white">{ev.event_name}</span>
                  <span className="text-xs font-mono text-slate-400">by {ev.service_account || ev.user_email}</span>
                </div>
                <div className="text-xs font-mono text-slate-400">
                  Source IP: <span className={ev.is_suspicious ? 'text-rose-400 font-bold' : 'text-slate-300'}>{ev.source_ip}</span>
                  {ev.is_suspicious && <span className="ml-2 text-rose-400 font-sans">(Untrusted source IP outside VPN range)</span>}
                </div>
                {ev.details_json && (
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    Details: {ev.details_json}
                  </div>
                )}
              </div>

              {ev.is_suspicious && isSecOpsOrAdmin && (
                <button
                  onClick={() => handleRevokeIAM(ev.service_account || ev.user_email || "principal")}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold shadow-glow-rose transition whitespace-nowrap"
                >
                  Revoke Credentials
                </button>
              )}
            </div>
          ))}
        </div>
      </GlassCard>

      {/* CVE Triage Modal */}
      {selectedCVE && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-space-850 border border-white/10 rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white font-mono flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-cyan-400" />
              SecOps Triage: {selectedCVE.cve_id}
            </h3>

            <div className="text-xs text-slate-300 space-y-1">
              <div><strong>Service:</strong> {selectedCVE.service_name}</div>
              <div><strong>Package:</strong> {selectedCVE.package_name} ({selectedCVE.affected_version} → {selectedCVE.fixed_version})</div>
              <div><strong>Attack Vector:</strong> {selectedCVE.attack_vector}</div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono text-slate-400">Triage Status:</label>
              <select
                value={triageStatus}
                onChange={(e) => setTriageStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-space-950 border border-white/10 text-xs font-mono text-slate-200"
              >
                <option value="OPEN">OPEN (Investigating / Triaged)</option>
                <option value="RESOLVED">RESOLVED (Mitigated / Patched)</option>
                <option value="IGNORED">IGNORED (False Positive)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono text-slate-400">Analyst Assessment Notes:</label>
              <textarea
                value={triageNotes}
                onChange={(e) => setTriageNotes(e.target.value)}
                placeholder="Enter forensic notes, mitigation steps, or container escape remediation details..."
                rows={3}
                className="w-full px-3 py-2 rounded-xl bg-space-950 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                onClick={() => setSelectedCVE(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={submitTriage}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white shadow-glow-cyan"
              >
                Confirm Triage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
