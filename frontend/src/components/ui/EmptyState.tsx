import React from 'react';
import { Card } from './Card';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon,
  action,
  className = '',
}) => {
  return (
    <Card className={`p-8 text-center ${className}`}>
      {icon && (
        <div className="mx-auto mb-3 inline-flex h-10 w-10 items-center justify-center rounded-card bg-subtle text-ink-2">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-ink-1">{title}</h3>
      {description && <p className="mt-1 text-sm text-ink-2 max-w-md mx-auto">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </Card>
  );
};

export default EmptyState;
