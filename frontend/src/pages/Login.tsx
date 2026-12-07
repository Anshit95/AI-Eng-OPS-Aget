import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  return (
    <main className="min-h-screen bg-canvas flex flex-col justify-center items-center p-6">
      <div className="w-full max-w-md">
        <Card elevated className="p-8">
          <div className="flex items-center gap-3 mb-6">
            <img
              src="/drishti-icon.svg"
              alt="Drishti logo"
              className="h-10 w-10 rounded-card flex-shrink-0"
            />
            <div>
              <h1 className="text-xl font-semibold text-ink-1">Sign in to Drishti</h1>
              <p className="text-sm text-ink-2">NexaTech Incident Operations Console</p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-card bg-semantic-critical-bg border border-semantic-critical-border text-semantic-critical text-xs font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-ink-1 mb-1.5">
                Corporate Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ink-3 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className="w-full pl-9 pr-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 placeholder-ink-3 focus:outline-none focus:border-accent"
                  placeholder="name@nexatech.internal"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-ink-1 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-ink-3 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full pl-9 pr-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 placeholder-ink-3 focus:outline-none focus:border-accent"
                  placeholder="Enter your password"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={loading}
              className="w-full py-2.5"
            >
              <span>{loading ? 'Signing in...' : 'Sign in'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </form>

          <p className="mt-6 pt-4 border-t border-border text-xs text-ink-2 leading-relaxed">
            Use your assigned account credentials to sign in. In development environments, demo passwords are configured via{' '}
            <code className="font-mono text-ink-1 bg-subtle px-1 py-0.5 rounded">DEMO_USER_PASSWORD</code>.
          </p>
        </Card>
      </div>
    </main>
  );
};
