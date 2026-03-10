import { cn } from '@/lib/utils';
import { SEVERITY_COLORS } from '@/lib/constants';
import { CheckCircle2, XCircle, AlertTriangle, Info } from 'lucide-react';
import type { CheckResult } from '@/types';

interface CheckResultCardProps {
  check: CheckResult;
  className?: string;
}

export default function CheckResultCard({ check, className }: CheckResultCardProps) {
  const color = SEVERITY_COLORS[check.severity];
  const Icon = check.passed
    ? CheckCircle2
    : check.severity === 'block' ? XCircle
    : check.severity === 'warning' ? AlertTriangle
    : Info;

  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-md border px-3 py-2.5 text-sm',
        check.passed ? 'border-border bg-card' : 'border-l-2',
        className,
      )}
      style={!check.passed ? { borderLeftColor: color } : undefined}
    >
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0"
        style={{ color: check.passed ? 'var(--profit)' : color }}
      />
      <div className="flex-1 min-w-0">
        <p className="font-medium text-foreground">
          {check.check_type.replace(/_/g, ' ')}
        </p>
        <p className="text-muted-foreground text-xs mt-0.5">{check.message}</p>
      </div>
      <span
        className={cn(
          'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase',
          check.passed ? 'bg-profit/10 text-profit' : 'bg-loss/10 text-loss',
        )}
      >
        {check.passed ? 'Pass' : 'Fail'}
      </span>
    </div>
  );
}
