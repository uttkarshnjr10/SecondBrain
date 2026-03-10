import { cn, formatINR } from '@/lib/utils';

interface PnlDisplayProps {
  paise: number;
  className?: string;
  showSign?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export default function PnlDisplay({ paise, className, showSign = true, size = 'md' }: PnlDisplayProps) {
  const isProfit = paise >= 0;
  const formatted = formatINR(Math.abs(paise));
  const sign = showSign ? (isProfit ? '+' : '-') : (paise < 0 ? '-' : '');

  const sizeClasses = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-xl font-semibold',
  };

  return (
    <span
      className={cn(
        'font-mono tabular-nums',
        isProfit ? 'text-profit' : 'text-loss',
        sizeClasses[size],
        className,
      )}
    >
      {sign}{formatted}
    </span>
  );
}
