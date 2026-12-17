'use client';

import React from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { Badge, Card } from '@/components/ui';

export function AIBudgetMeter({
  used,
  limit,
  aiLocked,
}: {
  used: number;
  limit: number;
  aiLocked: boolean;
}) {
  const remaining = Math.max(0, limit - used);
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          {aiLocked ? (
            <Lock className="h-4 w-4 text-rose-400" />
          ) : (
            <Sparkles className="h-4 w-4 text-sky-400" />
          )}
          <span>Shared Team AI Budget</span>
        </div>
        {aiLocked ? (
          <Badge variant="danger">LOCKDOWN ACTIVE</Badge>
        ) : remaining === 0 ? (
          <Badge variant="warning">BUDGET EXHAUSTED</Badge>
        ) : (
          <Badge variant="success">{remaining} Left</Badge>
        )}
      </div>

      <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full transition-all ${
            aiLocked
              ? 'bg-rose-500'
              : remaining <= 4
                ? 'bg-amber-500'
                : 'bg-sky-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
        <span>{used} used across all team members</span>
        <span className="font-mono font-semibold text-slate-200">
          {used} / {limit}
        </span>
      </div>
    </Card>
  );
}
