import { cn } from '@/lib/utils';
import { ESS_COLORS } from '@/lib/constants';
import type { EssLabel } from '@/types';

interface EssGaugeProps {
  score: number;
  label: EssLabel;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export default function EssGauge({ score, label, size = 'md', className }: EssGaugeProps) {
  const color = ESS_COLORS[label];
  const circumference = 2 * Math.PI * 45;
  const offset = circumference - (score / 100) * circumference;

  const dimensions = { sm: 80, md: 120, lg: 180 };
  const dim = dimensions[size];
  const fontSizes = { sm: 'text-lg', md: 'text-2xl', lg: 'text-4xl' };
  const labelSizes = { sm: 'text-[9px]', md: 'text-xs', lg: 'text-sm' };

  return (
    <div className={cn('relative inline-flex flex-col items-center', className)}>
      <svg width={dim} height={dim} viewBox="0 0 100 100" className="-rotate-90">
        {/* Background circle */}
        <circle
          cx="50" cy="50" r="45"
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          className="text-muted/30"
        />
        {/* Progress arc */}
        <circle
          cx="50" cy="50" r="45"
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn('font-mono font-bold', fontSizes[size])} style={{ color }}>
          {score}
        </span>
        <span className={cn('font-medium uppercase tracking-wider', labelSizes[size])} style={{ color }}>
          {label}
        </span>
      </div>
    </div>
  );
}
