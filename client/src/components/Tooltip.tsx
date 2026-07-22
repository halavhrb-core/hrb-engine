import { Tooltip as RadixTooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import React from 'react';

export default function Tooltip({ children, content }: { children: React.ReactNode; content: string }) {
  return (
    <RadixTooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent><p>{content}</p></TooltipContent>
    </RadixTooltip>
  );
}

export function ActionButton({ children, onClick, variant = 'default', className = '', label, tooltip, benefit }: { children?: React.ReactNode; onClick?: () => void; variant?: string; className?: string; label?: string; tooltip?: string; benefit?: string }) {
  const base = 'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors';
  const variants: Record<string, string> = {
    default: 'bg-primary text-primary-foreground hover:bg-primary/90',
    outline: 'border border-border hover:bg-accent',
    ghost: 'hover:bg-accent',
    danger: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
  };
  return (
    <button onClick={onClick} className={`${base} ${variants[variant] || variants.default} ${className}`} title={tooltip}>
      {children || label}
    </button>
  );
}
