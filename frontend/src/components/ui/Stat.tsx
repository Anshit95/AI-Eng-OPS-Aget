import React from 'react';
import { Card } from './Card';

export interface StatProps {
  label: string;
  value: React.ReactNode;
  meta?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export const Stat: React.FC<StatProps> = ({
  label,
  value,
  meta,
  footer,
  className = '',
}) => {
  return (
    <Card className={`p-5 ${className}`}>
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-ink-1 tabular-nums">{value}</span>
        {meta && <span className="text-xs text-ink-3 tabular-nums">{meta}</span>}
      </div>
      {footer && <div className="mt-3 pt-3 border-t border-border text-xs text-ink-2">{footer}</div>}
    </Card>
  );
};

export default Stat;
