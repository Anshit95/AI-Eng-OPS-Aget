import React from 'react';

export interface PageHeaderProps {
  title: string;
  description?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  meta,
  actions,
  className = '',
}) => {
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between ${className}`}>
      <div>
        {meta && <div className="mb-1.5 flex flex-wrap items-center gap-2">{meta}</div>}
        <h1 className="text-2xl font-semibold text-ink-1 tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-2 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">{actions}</div>}
    </div>
  );
};

export default PageHeader;
