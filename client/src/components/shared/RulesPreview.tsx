import type { StrategyRules } from '@/types';
import { formatINR } from '@/lib/utils';
import { Clock, Target, Shield, Calendar } from 'lucide-react';

interface RulesPreviewProps {
  rules: StrategyRules;
}

export default function RulesPreview({ rules }: RulesPreviewProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {/* Entry Conditions */}
      <div className="rounded-lg border border-border p-4">
        <div className="flex items-center gap-2 mb-3 text-sm font-medium text-foreground">
          <Clock className="h-4 w-4 text-primary" />
          Entry Conditions
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Time Window</dt>
            <dd className="font-mono text-foreground">{rules.entry_conditions.allowed_start_time} – {rules.entry_conditions.allowed_end_time}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Setup Types</dt>
            <dd className="text-foreground">{rules.entry_conditions.setup_types.join(', ')}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Volume Min</dt>
            <dd className="font-mono text-foreground">{rules.entry_conditions.volume_multiplier_min}x</dd>
          </div>
        </dl>
      </div>

      {/* Exit Rules */}
      <div className="rounded-lg border border-border p-4">
        <div className="flex items-center gap-2 mb-3 text-sm font-medium text-foreground">
          <Target className="h-4 w-4 text-primary" />
          Exit Rules
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Stop Loss</dt>
            <dd className="font-mono text-loss">{rules.exit_rules.stop_loss_pct}%</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Target</dt>
            <dd className="font-mono text-profit">{rules.exit_rules.target_pct}%</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Trailing Stop</dt>
            <dd>{rules.exit_rules.trailing_stop ? 'Yes' : 'No'}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Never Widen SL</dt>
            <dd>{rules.exit_rules.stop_never_widen ? 'Yes' : 'No'}</dd>
          </div>
        </dl>
      </div>

      {/* Session Limits */}
      <div className="rounded-lg border border-border p-4">
        <div className="flex items-center gap-2 mb-3 text-sm font-medium text-foreground">
          <Shield className="h-4 w-4 text-primary" />
          Session Limits
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Max Trades/Day</dt>
            <dd className="font-mono text-foreground">{rules.session_limits.max_trades_per_day}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Max Daily Loss</dt>
            <dd className="font-mono text-loss">{formatINR(rules.session_limits.max_daily_loss_paise)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Stop After Losses</dt>
            <dd className="font-mono text-foreground">{rules.session_limits.consecutive_loss_stop}</dd>
          </div>
        </dl>
      </div>

      {/* Skip Conditions */}
      <div className="rounded-lg border border-border p-4">
        <div className="flex items-center gap-2 mb-3 text-sm font-medium text-foreground">
          <Calendar className="h-4 w-4 text-primary" />
          Skip Conditions
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Skip Days</dt>
            <dd className="text-foreground">
              {rules.skip_conditions.skip_days.length > 0
                ? rules.skip_conditions.skip_days.join(', ')
                : 'None'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">VIX Limit</dt>
            <dd className="font-mono text-foreground">
              {rules.skip_conditions.skip_if_vix_above ?? 'N/A'}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
