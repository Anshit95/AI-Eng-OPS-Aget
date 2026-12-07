import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  elevated?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  onClick,
  elevated = false,
}) => {
  return (
    <div
      onClick={onClick}
      className={`bg-surface border border-border rounded-card transition-colors duration-150 ${
        elevated ? 'shadow-popover' : ''
      } ${onClick ? 'cursor-pointer hover:border-border-strong' : ''} ${className}`}
    >
      {children}
    </div>
  );
};

export default Card;
