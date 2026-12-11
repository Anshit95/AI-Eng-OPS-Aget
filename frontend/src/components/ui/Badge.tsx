import React from 'react';

export type BadgeVariant = 'neutral' | 'critical' | 'warning' | 'ok' | 'info' | 'accent';

export interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
  dot?: boolean;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-subtle text-ink-2 border-border',
  critical: 'bg-semantic-critical-bg text-semantic-critical border-semantic-critical-border',
  warning: 'bg-semantic-warning-bg text-semantic-warning border-semantic-warning-border',
  ok: 'bg-semantic-ok-bg text-semantic-ok border-semantic-ok-border',
  info: 'bg-semantic-info-bg text-semantic-info border-semantic-info-border',
  accent: 'bg-accent-tint text-accent border-accent/40',
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-ink-2',
  critical: 'bg-semantic-critical',
  warning: 'bg-semantic-warning',
  ok: 'bg-semantic-ok',
  info: 'bg-semantic-info',
  accent: 'bg-accent',
};

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'neutral',
  className = '',
  dot = false,
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border leading-5 whitespace-nowrap ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${DOT_CLASSES[variant]}`} aria-hidden="true" />}
      {children}
    </span>
  );
};

export default Badge;
