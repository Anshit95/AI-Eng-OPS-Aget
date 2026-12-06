import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, Server, AlertTriangle, Search, Shield, GitCommit,
  Bot, CheckSquare, FileText, Cpu, BookOpen, Users, LogOut, ChevronRight,
  ShieldAlert, Terminal, Eye, Lock
} from 'lucide-react';
import { getCurrentUser, clearAuth, api, setAuthToken } from '../services/api';
import { AmbientCanvas } from './AmbientCanvas';
import { LiveTelemetryTicker } from './LiveTelemetryTicker';
import { DrishtiWidget } from './DrishtiWidget';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const user = getCurrentUser();
  const [healthStatus, setHealthStatus] = useState<string>('healthy');
  const [freezeActive, setFreezeActive] = useState<boolean>(false);

  useEffect(() => {
    api.getHealth()
      .then(res => setHealthStatus(res.status))
      .catch(() => setHealthStatus('degraded'));

    api.getFreezeStatus()
      .then(res => setFreezeActive(!!res.emergency_freeze_active))
      .catch(() => {});
  }, []);

  const handleLogout = () => {
    clearAuth();
    navigate('/login');
  };

  const switchRole = async (email: string) => {
    try {
      const data = await api.login(email, "NexaTech2026!Secure");
      setAuthToken(data.access_token, data);
      window.location.reload();
    } catch (e) {
      alert("Role switch failed: " + e);
    }
  };

  const role = user?.role || 'Viewer';

  // Role visual identity configurations
  const roleConfig = {
    'Administrator': {
      label: 'Administrator',
      icon: Lock,
      badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-glow-indigo',
      title: 'Cluster Executive Command & Governance Deck',
      subtitle: 'Global Action Approvals • Cryptographic Audit Chain • Emergency Killswitches',
      accentColor: 'indigo'
    },
    'Security Analyst': {
      label: 'Security Analyst',
      icon: ShieldAlert,
      badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40 shadow-glow-rose',
      title: 'SOC Threat Hunting & Intelligence Room',
      subtitle: 'IAM Privilege Escalation • CVE Exploitability • Container Isolation',
      accentColor: 'rose'
    },
    'Engineer': {
      label: 'Lead Engineer',
      icon: Terminal,
      badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 shadow-glow-cyan',
      title: 'SRE & DevOps Operational Workbench',
      subtitle: 'Latency Heatmaps • P99 Scrubber • PR Blast Radius • Canary Rollbacks',
      accentColor: 'cyan'
    },
    'Viewer': {
      label: 'Observer',
      icon: Eye,
      badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-glow-emerald',
      title: 'Executive Reliability & SLA Read-Only Portal',
      subtitle: '99.98% High Availability Target • Postmortem Digests • Read-Only Mode',
      accentColor: 'emerald'
    }
  }[role] || {
    label: 'Ops User',
    icon: Activity,
    badgeClass: 'bg-slate-700/50 text-slate-300 border-slate-600',
    title: 'Operations Center',
    subtitle: 'NexaTech Enterprise Mesh',
    accentColor: 'indigo'
  };

  const navItems = [
    { name: 'Overview', path: '/', icon: Activity, roleHighlight: null },
    { name: 'Services', path: '/services', icon: Server, roleHighlight: 'Engineer' },
    { name: 'Incidents', path: '/incidents', icon: AlertTriangle, roleHighlight: null },
    { name: 'AI Investigation', path: '/investigation', icon: Search, roleHighlight: null },
    { name: 'Ask Drishti', path: '/drishti', icon: Bot, roleHighlight: null },
    { name: 'Security Intelligence', path: '/security', icon: Shield, roleHighlight: 'Security Analyst' },
    { name: 'Deployment Risk', path: '/deployments', icon: GitCommit, roleHighlight: 'Engineer' },
    { name: 'Agent Activity', path: '/agent-activity', icon: Bot, roleHighlight: null },
    { name: 'Approval Queue', path: '/approvals', icon: CheckSquare, roleHighlight: 'Administrator' },
    { name: 'Reports & Postmortems', path: '/reports', icon: FileText, roleHighlight: 'Viewer' },
    { name: 'Model Evaluation', path: '/models', icon: Cpu, roleHighlight: null },
    { name: 'Knowledge Base', path: '/knowledge', icon: BookOpen, roleHighlight: null },
    { name: 'User Management', path: '/settings', icon: Users, roleHighlight: 'Administrator' },
  ];

  const RoleIcon = roleConfig.icon;

  return (
    <div className="relative min-h-screen flex flex-col bg-space-900 text-slate-100 overflow-hidden select-none">
      {/* ActiveTheory-inspired dynamic canvas particles background */}
      <AmbientCanvas />

      {/* Live Operational Telemetry Ticker */}
      <div className="relative z-20">
        <LiveTelemetryTicker />
      </div>

      <div className="flex-1 flex overflow-hidden relative z-10">
        {/* Sidebar */}
        <aside className="w-64 flex-shrink-0 bg-space-950/75 backdrop-blur-2xl border-r border-white/10 flex flex-col justify-between">
          <div>
            {/* Brand Header */}
            <div className="h-16 flex items-center px-6 border-b border-white/10 gap-3">
              <img
                src="/drishti-icon.svg"
                alt="Drishti"
                className="h-10 w-10 rounded-xl shadow-glow-drishti"
              />
              <div>
                <div className="font-bold text-sm tracking-wide text-white flex items-center gap-1.5">
                  <span>Drishti Ops</span>
                </div>
                <div className="text-[10px] text-teal-300 font-mono tracking-wider">Sees incident, proves cause</div>
              </div>
            </div>

            {/* Current Role Identity Card */}
            <div className="p-3 mx-3 my-3 rounded-xl bg-space-900/80 border border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">Active Workspace</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${roleConfig.badgeClass}`}>
                  {roleConfig.label}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-200 mt-1 truncate">{user?.full_name || 'Ops Engineer'}</div>
              <div className="text-[11px] text-slate-400 font-mono truncate">{user?.email || 'admin@nexatech.internal'}</div>
            </div>

            {/* Navigation Menu */}
            <nav className="p-3 space-y-1 overflow-y-auto max-h-[calc(100vh-19rem)]">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
                const isRolePrimary = item.roleHighlight === role;

                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all duration-200 ${
                      isActive
                        ? 'bg-gradient-to-r from-indigo-600/30 to-cyan-600/20 text-cyan-300 border border-cyan-500/40 shadow-glow-cyan font-semibold'
                        : isRolePrimary
                        ? 'text-slate-200 hover:bg-space-850/80 border border-white/5'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-space-850/50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-400' : isRolePrimary ? 'text-indigo-400' : 'text-slate-400'}`} />
                      <span>{item.name}</span>
                    </div>
                    {isRolePrimary && (
                      <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" title="Recommended for your role" />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Role Switcher & User Account */}
          <div className="p-4 border-t border-white/10 bg-space-950/90">
            <div className="text-[10px] font-mono text-cyan-400 mb-2 uppercase tracking-wider flex items-center justify-between">
              <span>Switch Role View:</span>
              <span className="text-slate-500">RBAC 2.0</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-medium">
              <button
                onClick={() => switchRole('admin@nexatech.internal')}
                className={`px-2 py-1.5 rounded-lg text-left transition truncate flex items-center gap-1.5 ${
                  role === 'Administrator'
                    ? 'bg-indigo-600 text-white font-bold ring-1 ring-indigo-400 shadow-glow-indigo'
                    : 'bg-space-850 text-slate-400 hover:bg-space-800 hover:text-white'
                }`}
              >
                👑 <span>Admin</span>
              </button>
              <button
                onClick={() => switchRole('sec.analyst@nexatech.internal')}
                className={`px-2 py-1.5 rounded-lg text-left transition truncate flex items-center gap-1.5 ${
                  role === 'Security Analyst'
                    ? 'bg-rose-600 text-white font-bold ring-1 ring-rose-400 shadow-glow-rose'
                    : 'bg-space-850 text-slate-400 hover:bg-space-800 hover:text-white'
                }`}
              >
                🛡️ <span>SecOps</span>
              </button>
              <button
                onClick={() => switchRole('lead.engineer@nexatech.internal')}
                className={`px-2 py-1.5 rounded-lg text-left transition truncate flex items-center gap-1.5 ${
                  role === 'Engineer'
                    ? 'bg-cyan-600 text-white font-bold ring-1 ring-cyan-400 shadow-glow-cyan'
                    : 'bg-space-850 text-slate-400 hover:bg-space-800 hover:text-white'
                }`}
              >
                🛠️ <span>Engineer</span>
              </button>
              <button
                onClick={() => switchRole('ops.viewer@nexatech.internal')}
                className={`px-2 py-1.5 rounded-lg text-left transition truncate flex items-center gap-1.5 ${
                  role === 'Viewer'
                    ? 'bg-emerald-600 text-white font-bold ring-1 ring-emerald-400 shadow-glow-emerald'
                    : 'bg-space-850 text-slate-400 hover:bg-space-800 hover:text-white'
                }`}
              >
                👁️ <span>Viewer</span>
              </button>
            </div>

            <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between">
              <div className="text-[10px] font-mono text-slate-400">
                NexaTech v2.4.2
              </div>
              <button
                onClick={handleLogout}
                title="Logout"
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-400 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-space-900/60 backdrop-blur-md">
          {/* Top Workspace Header */}
          <header className="h-16 bg-space-950/60 backdrop-blur-xl border-b border-white/10 flex items-center justify-between px-8 flex-shrink-0">
            <div className="flex items-center gap-4">
              <div className={`p-2 rounded-xl border ${roleConfig.badgeClass}`}>
                <RoleIcon className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-white tracking-wide">{roleConfig.title}</div>
                <div className="text-[11px] text-slate-400 font-mono">{roleConfig.subtitle}</div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              {/* Emergency Freeze indicator if active */}
              {freezeActive && (
                <div className="px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[11px] font-mono font-bold animate-pulse flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-500"></span>
                  EMERGENCY FREEZE ACTIVE
                </div>
              )}

              {/* System Health Status */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-space-850/80 border border-white/10 text-xs">
                <span className={`h-2 w-2 rounded-full ${healthStatus === 'healthy' ? 'bg-emerald-400 shadow-glow-emerald animate-pulse' : 'bg-amber-400'}`}></span>
                <span className="text-slate-300 font-mono text-[11px]">System: {healthStatus.toUpperCase()}</span>
              </div>

              <div className="hidden lg:block text-xs font-mono text-slate-400 border-l border-white/10 pl-4">
                <span className="text-cyan-400">PostgreSQL 17</span> • <span className="text-indigo-400">pgvector</span> • <span className="text-emerald-400">Gemini ADK</span>
              </div>
            </div>
          </header>

          {/* Scrollable Page Body */}
          <main className="flex-1 overflow-y-auto p-8 relative">
            {children}
          </main>
        </div>
      </div>

      {/* Floating Drishti Copilot Widget */}
      <DrishtiWidget />
    </div>
  );
};
export default Layout;
