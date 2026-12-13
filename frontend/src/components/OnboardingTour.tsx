import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, Compass, X } from 'lucide-react';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

const TOUR_STEPS = [
  {
    title: '1. Start at Overview',
    body: 'Overview leads with the highest-severity open incident and its recommended next step, followed by real-time service health and pressure charts.',
  },
  {
    title: '2. Investigate with Evidence',
    body: 'Run an AI Investigation or open Ask Drishti to correlate logs, metrics, deployments, and CVEs. Every claim cites a verified evidence ID.',
  },
  {
    title: '3. Approve Before Executing',
    body: 'Engineers propose rollbacks or mitigations into the Approval Queue. Separation of duties requires an independent Administrator to approve.',
  },
  {
    title: '4. Quick Search & Themes',
    body: 'Press Ctrl+K (or Cmd+K) anywhere to jump between pages, incidents, and services, or toggle light/dark mode in the top bar.',
  },
];

export const OnboardingTour: React.FC = () => {
  const [dismissed, setDismissed] = useState<boolean>(
    () => localStorage.getItem('drishti_onboarding_dismissed') === '1'
  );
  const [completed, setCompleted] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('drishti_onboarding_steps') || '{}');
    } catch {
      return {};
    }
  });
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  if (dismissed) return null;

  const markStep = (key: string) => {
    const next = { ...completed, [key]: !completed[key] };
    setCompleted(next);
    localStorage.setItem('drishti_onboarding_steps', JSON.stringify(next));
  };

  const handleDismiss = () => {
    localStorage.setItem('drishti_onboarding_dismissed', '1');
    setDismissed(true);
  };

  const checklist = [
    { key: 'incident', label: 'Inspect the urgent P0 incident', to: '/incidents' },
    { key: 'drishti', label: 'Ask Drishti a diagnostic question', to: '/drishti' },
    { key: 'approvals', label: 'Review the Approval Queue', to: '/approvals' },
    { key: 'integrations', label: 'Verify Integrations & Plan Usage', to: '/integrations' },
  ];

  const doneCount = checklist.filter((c) => completed[c.key]).length;

  return (
    <>
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink-1">
              Getting Started ({doneCount}/{checklist.length})
            </h2>
            <p className="text-xs text-ink-2">
              Explore the incident workflow or launch the 30-second guided tour.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => { setTourStep(0); setTourOpen(true); }}>
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guided tour</span>
            </Button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss getting started checklist"
              className="p-1.5 rounded-card text-ink-3 hover:text-ink-1 hover:bg-subtle"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {checklist.map((item) => {
            const isDone = Boolean(completed[item.key]);
            return (
              <div
                key={item.key}
                className="p-3 rounded-card bg-sidebar border border-border flex items-center justify-between gap-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => markStep(item.key)}
                  aria-label={`Mark ${item.label} complete`}
                  className="text-ink-2 hover:text-ink-1 flex-shrink-0"
                >
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-semantic-ok" />
                  ) : (
                    <Circle className="w-4 h-4 text-ink-3" />
                  )}
                </button>
                <Link
                  to={item.to}
                  onClick={() => markStep(item.key)}
                  className={`flex-1 font-medium hover:underline truncate ${
                    isDone ? 'line-through text-ink-3' : 'text-ink-1'
                  }`}
                >
                  {item.label}
                </Link>
              </div>
            );
          })}
        </div>
      </Card>

      {tourOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guided-tour-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <Card elevated className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="guided-tour-title" className="text-base font-semibold text-ink-1">
                {TOUR_STEPS[tourStep].title}
              </h3>
              <button
                type="button"
                onClick={() => setTourOpen(false)}
                aria-label="Close guided tour"
                className="p-1 rounded hover:bg-subtle text-ink-3 hover:text-ink-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-ink-2 leading-relaxed">{TOUR_STEPS[tourStep].body}</p>
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <span className="text-xs font-mono text-ink-3 tabular-nums">
                Step {tourStep + 1} of {TOUR_STEPS.length}
              </span>
              <div className="flex items-center gap-2">
                {tourStep > 0 && (
                  <Button variant="secondary" size="sm" onClick={() => setTourStep((s) => s - 1)}>
                    Back
                  </Button>
                )}
                {tourStep < TOUR_STEPS.length - 1 ? (
                  <Button variant="primary" size="sm" onClick={() => setTourStep((s) => s + 1)}>
                    Next
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => setTourOpen(false)}>
                    Done
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </div>
      )}
    </>
  );
};
