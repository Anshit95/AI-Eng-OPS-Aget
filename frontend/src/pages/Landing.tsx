import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, FileSearch, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

export const Landing: React.FC = () => {
  const [plans, setPlans] = useState<any[]>([]);

  useEffect(() => {
    api
      .getPricing()
      .then((res) => setPlans(res.plans || []))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-canvas text-ink-1">
      {/* Top Bar */}
      <header className="bg-surface border-b border-border">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img src="/drishti-icon.svg" alt="Drishti logo" className="h-8 w-8 rounded-md" />
            <span className="font-semibold text-base text-ink-1">Drishti</span>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/pricing" className="text-xs font-medium text-ink-2 hover:text-ink-1">
              Pricing
            </Link>
            <Link to="/login">
              <Button variant="secondary" size="sm">Sign in</Button>
            </Link>
            <Link to="/login">
              <Button variant="primary" size="sm">
                <span>Try the demo</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-14 space-y-16">
        {/* Hero / Problem */}
        <section className="space-y-5 max-w-3xl">
          <Badge variant="accent">For engineering teams of 5–30 people</Badge>
          <h1 className="text-3xl sm:text-4xl font-semibold text-ink-1 tracking-tight leading-tight">
            Incident triage that proves every claim from telemetry and never acts without approval.
          </h1>
          <p className="text-base text-ink-2 leading-relaxed">
            Small engineering teams do not have a 24/7 dedicated SRE or SecOps desk. When a 2 AM
            outage hits, Drishti correlates metrics, logs, deployments, CVEs, and runbooks using
            read-only tools—then verifies every number and version against raw tool outputs before
            showing it to your on-call engineer.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link to="/login">
              <Button variant="primary" size="md">
                <span>Try the demo</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </Link>
            <Link to="/pricing">
              <Button variant="secondary" size="md">View plans &amp; pricing</Button>
            </Link>
          </div>
        </section>

        {/* How Evidence-Checked AI Works */}
        <section aria-label="How evidence-checked AI works" className="space-y-4">
          <h2 className="text-xl font-semibold text-ink-1">How evidence-checked AI works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Card className="p-6 space-y-2.5">
              <FileSearch className="w-5 h-5 text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink-1">1. Typed Read-Only Tools</h3>
              <p className="text-xs text-ink-2 leading-relaxed">
                Every metric query, log search, deployment diff, and CVE lookup is assigned a stable{' '}
                <code className="font-mono bg-subtle px-1 rounded">evidence_id</code>. Secrets and
                PII are redacted before any LLM call.
              </p>
            </Card>
            <Card className="p-6 space-y-2.5">
              <ShieldCheck className="w-5 h-5 text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink-1">2. Deterministic Claim Verifier</h3>
              <p className="text-xs text-ink-2 leading-relaxed">
                An independent Critic and deterministic verifier check versions, SHAs, and metric
                values against tool outputs. Unverified claims are stripped, and weak evidence
                triggers honest abstention.
              </p>
            </Card>
            <Card className="p-6 space-y-2.5">
              <CheckCircle2 className="w-5 h-5 text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink-1">3. Approval-Gated Rollbacks</h3>
              <p className="text-xs text-ink-2 leading-relaxed">
                Drishti can propose a rollback or containment action, but only an Administrator can
                approve it (enforcing separation of duties), followed by post-action verification.
              </p>
            </Card>
          </div>
        </section>

        {/* Pricing Summary */}
        {plans.length > 0 && (
          <section aria-label="Pricing summary" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold text-ink-1">Simple per-user pricing</h2>
              <Link to="/pricing" className="text-xs font-medium text-accent hover:underline">
                Full comparison →
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {plans.map((p) => (
                <Card key={p.id} className="p-6 space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-ink-1">{p.name}</h3>
                    <div className="mt-1 flex items-baseline gap-1 tabular-nums">
                      <span className="text-2xl font-semibold text-ink-1">
                        ${p.price_monthly_usd}
                      </span>
                      <span className="text-xs text-ink-2">/ user / month</span>
                    </div>
                    <p className="text-xs text-ink-2 mt-1.5">{p.tagline}</p>
                  </div>
                  <ul className="space-y-1.5 text-xs text-ink-1 pt-2 border-t border-border">
                    {(p.highlights || []).map((h: string) => (
                      <li key={h} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-semantic-ok mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
