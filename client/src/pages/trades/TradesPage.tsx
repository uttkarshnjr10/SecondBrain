import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import PnlDisplay from '@/components/shared/PnlDisplay';
import { listTrades } from '@/api/trades';
import { formatDate, formatTime } from '@/lib/utils';
import { ArrowLeftRight, Search, ChevronLeft, ChevronRight, ArrowUpRight, ArrowDownRight } from 'lucide-react';

export default function TradesPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const limit = 20;

  const { data: trades, isLoading } = useQuery({
    queryKey: ['trades', page, fromDate, toDate],
    queryFn: () =>
      listTrades({
        page,
        limit,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      }),
  });

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            <ArrowLeftRight className="h-6 w-6" />
            Trade Journal
          </h1>
          <p className="text-sm text-muted-foreground">Your complete trade history with rule compliance</p>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Filter:</span>
            </div>
            <Input
              type="date"
              className="w-auto"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
            />
            <span className="text-sm text-muted-foreground">to</span>
            <Input
              type="date"
              className="w-auto"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1); }}
            />
            {(fromDate || toDate) && (
              <Button variant="ghost" size="sm" onClick={() => { setFromDate(''); setToDate(''); setPage(1); }}>
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Trades Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Trades</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : !trades?.length ? (
            <div className="flex flex-col items-center py-12">
              <ArrowLeftRight className="h-12 w-12 text-muted-foreground/30 mb-3" />
              <p className="text-sm text-muted-foreground">No trades found</p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="pb-2 text-left font-medium">Time</th>
                      <th className="pb-2 text-left font-medium">Instrument</th>
                      <th className="pb-2 text-left font-medium">Direction</th>
                      <th className="pb-2 text-left font-medium">Setup</th>
                      <th className="pb-2 text-right font-medium">Qty</th>
                      <th className="pb-2 text-right font-medium">P&L</th>
                      <th className="pb-2 text-right font-medium">Violations</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trades.map((trade) => (
                      <tr
                        key={trade.id}
                        className="border-b border-border/50 hover:bg-muted/50 cursor-pointer transition-colors"
                        onClick={() => navigate(`/trades/${trade.id}`)}
                      >
                        <td className="py-2.5">
                          <span className="font-medium">{formatDate(trade.entry_time)}</span>
                          <br />
                          <span className="text-xs text-muted-foreground">{formatTime(trade.entry_time)}</span>
                        </td>
                        <td className="py-2.5 font-mono font-medium">{trade.instrument}</td>
                        <td className="py-2.5">
                          <span className="inline-flex items-center gap-1">
                            {trade.direction === 'long' ? (
                              <ArrowUpRight className="h-3.5 w-3.5 text-profit" />
                            ) : (
                              <ArrowDownRight className="h-3.5 w-3.5 text-loss" />
                            )}
                            {trade.direction.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-2.5">
                          {trade.setup_type ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {trade.setup_type}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right">{trade.quantity}</td>
                        <td className="py-2.5 text-right">
                          {trade.pnl_paise != null ? (
                            <PnlDisplay paise={trade.pnl_paise} />
                          ) : (
                            <Badge variant="outline" className="text-[10px]">Open</Badge>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          {trade.rule_violations.length > 0 ? (
                            <Badge variant="destructive" className="text-[10px]">
                              {trade.rule_violations.length}
                            </Badge>
                          ) : (
                            <span className="text-profit text-xs">Clean</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden space-y-2">
                {trades.map((trade) => (
                  <div
                    key={trade.id}
                    className="rounded-lg border border-border p-3 cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => navigate(`/trades/${trade.id}`)}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium text-sm">{trade.instrument}</span>
                      {trade.pnl_paise != null ? (
                        <PnlDisplay paise={trade.pnl_paise} />
                      ) : (
                        <Badge variant="outline" className="text-[10px]">Open</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                      <span>{formatDate(trade.entry_time)}</span>
                      <span>•</span>
                      <span className="flex items-center gap-0.5">
                        {trade.direction === 'long' ? (
                          <ArrowUpRight className="h-3 w-3 text-profit" />
                        ) : (
                          <ArrowDownRight className="h-3 w-3 text-loss" />
                        )}
                        {trade.direction.toUpperCase()}
                      </span>
                      {trade.rule_violations.length > 0 && (
                        <>
                          <span>•</span>
                          <Badge variant="destructive" className="text-[10px]">
                            {trade.rule_violations.length} violation{trade.rule_violations.length > 1 ? 's' : ''}
                          </Badge>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between pt-4">
                <span className="text-sm text-muted-foreground">
                  Page {page}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!trades || trades.length < limit}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
