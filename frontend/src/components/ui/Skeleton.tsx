import React from 'react';
import { Card } from './Card';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse rounded bg-subtle ${className}`} aria-hidden="true" />
);

export const PageSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-6" aria-busy="true" aria-label="Loading page content">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-2">
        <SkeletonBlock className="h-7 w-64" />
        <SkeletonBlock className="h-4 w-96 max-w-full" />
      </div>
      <SkeletonBlock className="h-9 w-32" />
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="p-5 space-y-3">
          <SkeletonBlock className="h-3.5 w-24" />
          <SkeletonBlock className="h-7 w-16" />
          <SkeletonBlock className="h-3 w-full" />
        </Card>
      ))}
    </div>

    <Card className="p-5 space-y-3">
      <SkeletonBlock className="h-5 w-44" />
      <div className="space-y-2.5 pt-2">
        {Array.from({ length: rows }).map((_, i) => (
          <SkeletonBlock key={i} className="h-10 w-full" />
        ))}
      </div>
    </Card>
  </div>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div
    role="alert"
    className="p-4 rounded-card bg-semantic-critical-bg border border-semantic-critical-border text-semantic-critical text-xs flex flex-wrap items-center justify-between gap-3"
  >
    <span className="font-medium">{message}</span>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="px-3 py-1 rounded-card bg-surface border border-border text-ink-1 font-medium hover:bg-subtle transition-colors"
      >
        Retry
      </button>
    )}
  </div>
);
