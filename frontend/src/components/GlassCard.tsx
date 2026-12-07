import React from 'react';
import { Card } from './ui/Card';

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  accent?: 'indigo' | 'cyan' | 'violet' | 'emerald' | 'rose' | 'amber';
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  className = '',
  onClick,
}) => {
  return (
    <Card onClick={onClick} className={className}>
      {children}
    </Card>
  );
};

export default GlassCard;
