import { cn } from '@/lib/utils';
import { VERDICT_CONFIG } from '@/lib/constants';
import type { GuardianVerdict } from '@/types';

interface VerdictBadgeProps {
  verdict: GuardianVerdict;
  size?: 'sm' | 'lg';
  className?: string;
}

export default function VerdictBadge({ verdict, size = 'sm', className }: VerdictBadgeProps) {
  const config = VERDICT_CONFIG[verdict];

  if (size === 'lg') {
    return (
      <div
        className={cn('flex items-center gap-3 rounded-lg px-5 py-4', className)}
        style={{ backgroundColor: config.bg, borderLeft: `4px solid ${config.color}` }}
      >
        <span className="text-2xl">{config.icon}</span>
        <div>
          <p className="text-lg font-semibold" style={{ color: config.color }}>{verdict}</p>
          <p className="text-sm text-muted-foreground">{config.label}</p>
        </div>
      </div>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
        className,
      )}
      style={{ backgroundColor: config.bg, color: config.color }}
    >
      <span>{config.icon}</span>
      {verdict}
    </span>
  );
}
