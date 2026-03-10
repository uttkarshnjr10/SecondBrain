import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import PnlDisplay from '@/components/shared/PnlDisplay';
import CheckResultCard from '@/components/shared/CheckResultCard';
import { getTradeById } from '@/api/trades';
import { formatINR, formatDateTime } from '@/lib/utils';
import { ArrowLeft, ArrowUpRight, ArrowDownRight, Hash, Target, ShieldAlert } from 'lucide-react';
import type { CheckResult } from '@/types';

export default function TradeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: trade, isLoading } = useQuery({
    queryKey: ['trade', id],
    queryFn: () => getTradeById(id!),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="space-y-6 animate-fade-in">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      </div>
    );
  }

  if (!trade) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <p className="text-muted-foreground mb-4">Trade not found</p>
        <Button variant="outline" onClick={() => navigate('/trades')}>
          <ArrowLeft className="h-4 w-4" /> Back to Trades
        </Button>
      </div>
    );
  }

  const isLong = trade.direction === 'long';
  const isOpen = trade.exit_price == null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate('/trades')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            {trade.instrument}
            <span className="inline-flex items-center gap-1 text-base">
              {isLong ? (
                <ArrowUpRight className="h-4 w-4 text-profit" />
              ) : (
                <ArrowDownRight className="h-4 w-4 text-loss" />
              )}
              <span className={isLong ? 'text-profit' : 'text-loss'}>
                {trade.direction.toUpperCase()}
              </span>
            </span>
          </h1>
          <p className="text-sm text-muted-foreground">{formatDateTime(trade.entry_time)}</p>
        </div>
        {trade.pnl_paise != null && (
          <PnlDisplay paise={trade.pnl_paise} className="text-xl" />
        )}
        {isOpen && <Badge variant="outline">Open</Badge>}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Trade Info */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Hash className="h-4 w-4" />
              Trade Details
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <Row label="Entry Price" value={formatINR(trade.entry_price)} />
              <Row label="Exit Price" value={trade.exit_price != null ? formatINR(trade.exit_price) : '—'} />
              <Row label="Quantity" value={String(trade.quantity)} />
              <Row label="Entry Time" value={formatDateTime(trade.entry_time)} />
              <Row label="Exit Time" value={trade.exit_time ? formatDateTime(trade.exit_time) : '—'} />
              {trade.setup_type && (
                <Row
                  label="Setup Type"
                  value={
                    <Badge variant="secondary" className="text-[10px]">
                      {trade.setup_type}
                    </Badge>
                  }
                />
              )}
              <Row label="Session" value={trade.session_id.slice(0, 8) + '...'} />
            </dl>
          </CardContent>
        </Card>

        {/* Rule Violations */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" />
              Rule Compliance
              {trade.rule_violations.length > 0 ? (
                <Badge variant="destructive" className="ml-auto text-[10px]">
                  {trade.rule_violations.length} violation{trade.rule_violations.length > 1 ? 's' : ''}
                </Badge>
              ) : (
                <Badge variant="profit" className="ml-auto text-[10px]">Clean</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {trade.rule_violations.length > 0 ? (
              <div className="space-y-2">
                {trade.rule_violations.map((v, i) => (
                  <CheckResultCard
                    key={i}
                    check={v as CheckResult}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center py-8">
                <Target className="h-10 w-10 text-profit/30 mb-2" />
                <p className="text-sm text-muted-foreground">
                  All rules followed — disciplined trade!
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
