import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import RulesPreview from '@/components/shared/RulesPreview';
import { createStrategy, parseStrategy } from '@/api/strategies';
import { Wand2, Save, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import type { ParseResult } from '@/types';

export default function CreateStrategyPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [rawText, setRawText] = useState('');
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);

  const parseMut = useMutation({
    mutationFn: () => parseStrategy(rawText),
    onSuccess: (data) => {
      setParseResult(data);
      toast.success('Rules parsed successfully');
    },
    onError: () => toast.error('Failed to parse rules'),
  });

  const saveMut = useMutation({
    mutationFn: () => createStrategy(name, rawText),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['strategies'] });
      toast.success('Strategy created');
      navigate('/strategies');
    },
    onError: () => toast.error('Failed to create strategy'),
  });

  const canParse = rawText.length >= 50;
  const canSave = name.length >= 3 && canParse;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Create Strategy</h1>
        <p className="text-sm text-muted-foreground">
          Describe your trading rules in plain English — our AI will parse them into structured rules
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Input Panel */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Strategy Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="name">Strategy Name</Label>
                <Input
                  id="name"
                  placeholder="e.g., Nifty Breakout Strategy"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                />
                <p className="text-xs text-muted-foreground">{name.length}/100 characters</p>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="rules">Trading Rules</Label>
                <Textarea
                  id="rules"
                  placeholder="Trade only between 9:30 AM and 2:30 PM IST. Only take breakout and reversal setups. Maximum 5 trades per day with a daily loss limit of 5000 rupees. Always use stop loss with minimum 1:2 risk-reward ratio. Stop trading after 3 consecutive losses."
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  className="min-h-[200px] font-mono text-sm"
                  maxLength={5000}
                />
                <p className="text-xs text-muted-foreground">
                  {rawText.length}/5000 characters {rawText.length < 50 && '(minimum 50)'}
                </p>
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => parseMut.mutate()}
                  disabled={!canParse || parseMut.isPending}
                >
                  <Wand2 className="h-4 w-4" />
                  {parseMut.isPending ? 'Parsing...' : 'Preview Parse'}
                </Button>
                <Button
                  onClick={() => saveMut.mutate()}
                  disabled={!canSave || saveMut.isPending}
                >
                  <Save className="h-4 w-4" />
                  {saveMut.isPending ? 'Saving...' : 'Save Strategy'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Preview Panel */}
        <div className="space-y-4">
          {parseResult ? (
            <>
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">Parsed Rules</CardTitle>
                    <Badge variant={parseResult.confidence >= 0.8 ? 'profit' : parseResult.confidence >= 0.5 ? 'warn' : 'loss'}>
                      {(parseResult.confidence * 100).toFixed(0)}% confidence
                    </Badge>
                  </div>
                  {parseResult.degraded_mode && (
                    <CardDescription className="text-warn">
                      <AlertTriangle className="inline h-3 w-3 mr-1" />
                      AI unavailable — using fallback parser
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent>
                  <RulesPreview rules={parseResult.rules_json} />
                </CardContent>
              </Card>

              {parseResult.ambiguities.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-warn" />
                      Assumptions Made
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5">
                      {parseResult.ambiguities.map((a, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                          <span className="text-warn mt-1">•</span>
                          {a}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {parseResult.warnings.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-loss" />
                      Warnings
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5">
                      {parseResult.warnings.map((w, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-loss">
                          <span className="mt-1">•</span>
                          {w}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16">
                <Wand2 className="h-12 w-12 text-muted-foreground/30 mb-4" />
                <p className="text-sm text-muted-foreground text-center">
                  Write your trading rules and click <strong>"Preview Parse"</strong> to see the AI-extracted rules
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
