import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setAuthToken } from '../services/api';
import { AmbientCanvas } from '../components/AmbientCanvas';
import { GlassCard } from '../components/GlassCard';
import { Lock, Mail, ArrowRight, UserCheck, Shield } from 'lucide-react';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@nexatech.internal');
  const [password, setPassword] = useState('NexaTech2026!Secure');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await api.login(email, password);
      setAuthToken(data.access_token, data);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setEmail(demoEmail);
    setLoading(true);
    setError(null);
    try {
      const data = await api.login(demoEmail, "NexaTech2026!Secure");
      setAuthToken(data.access_token, data);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-space-900 flex flex-col justify-center items-center p-6 overflow-hidden">
      {/* Interactive ActiveTheory Ambient Canvas */}
      <AmbientCanvas />

      <div className="relative z-10 w-full max-w-md">
        <GlassCard accent="cyan" className="p-8 shadow-2xl">
          <div className="flex items-center gap-3.5 mb-6">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-tr from-cyan-500 via-indigo-600 to-violet-500 flex items-center justify-center font-bold text-white shadow-glow-indigo">
              ⚡
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-white tracking-wide neon-text-cyan">NexaTech Operations</h1>
              <p className="text-xs text-cyan-300 font-mono">AI Engineering & Security Intelligence</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-mono">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Corporate Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-cyan-400 absolute left-3 top-3" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full pl-9 pr-3 py-2.5 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono transition"
                  placeholder="name@nexatech.internal"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-cyan-400 absolute left-3 top-3" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full pl-9 pr-3 py-2.5 bg-space-950/80 border border-white/10 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono transition"
                  placeholder="••••••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition shadow-glow-cyan disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In to Operations Console'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* 4 Distinct Role Demo Fast-Login Accounts */}
          <div className="mt-8 pt-6 border-t border-white/10">
            <div className="text-[11px] font-mono text-cyan-300 mb-3 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
              <span>1-Click Role-Specific Workspace Sign In:</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button
                onClick={() => quickLogin('admin@nexatech.internal')}
                className="p-2.5 rounded-xl bg-space-950/70 hover:bg-indigo-600/30 text-left border border-white/10 hover:border-indigo-400/50 transition"
              >
                <div className="font-bold text-indigo-300">👑 Administrator</div>
                <div className="text-[10px] text-slate-400 font-mono">Killswitch & Approvals</div>
              </button>
              <button
                onClick={() => quickLogin('sec.analyst@nexatech.internal')}
                className="p-2.5 rounded-xl bg-space-950/70 hover:bg-rose-600/30 text-left border border-white/10 hover:border-rose-400/50 transition"
              >
                <div className="font-bold text-rose-300">🛡️ SecOps Analyst</div>
                <div className="text-[10px] text-slate-400 font-mono">Threat Graph & Quarantine</div>
              </button>
              <button
                onClick={() => quickLogin('lead.engineer@nexatech.internal')}
                className="p-2.5 rounded-xl bg-space-950/70 hover:bg-cyan-600/30 text-left border border-white/10 hover:border-cyan-400/50 transition"
              >
                <div className="font-bold text-cyan-300">🛠️ Lead Engineer</div>
                <div className="text-[10px] text-slate-400 font-mono">Canary & Rollbacks</div>
              </button>
              <button
                onClick={() => quickLogin('ops.viewer@nexatech.internal')}
                className="p-2.5 rounded-xl bg-space-950/70 hover:bg-emerald-600/30 text-left border border-white/10 hover:border-emerald-400/50 transition"
              >
                <div className="font-bold text-emerald-300">👁️ Ops Viewer</div>
                <div className="text-[10px] text-slate-400 font-mono">Read-Only SLA Portal</div>
              </button>
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
};
