'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Clock, PauseCircle } from 'lucide-react';
import type { TimerSnapshot } from '@/types';

function formatSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function ServerCountdown({ timer }: { timer: TimerSnapshot | null }) {
  const [tick, setTick] = useState(0);

  // Offset between server clock and local clock at snapshot arrival
  const clockOffsetMs = useMemo(() => {
    if (!timer?.server_timestamp) return 0;
    return new Date(timer.server_timestamp).getTime() - Date.now();
  }, [timer?.server_timestamp]);

  useEffect(() => {
    if (!timer || timer.stage_status !== 'active') return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [timer]);

  const remainingSeconds = useMemo(() => {
    void tick;
    if (!timer) return 0;
    if (timer.stage_status !== 'active' || !timer.end_at) {
      return timer.remaining_seconds;
    }
    const authoritativeNow = Date.now() + clockOffsetMs;
    const endMs = new Date(timer.end_at).getTime();
    return Math.max(0, Math.floor((endMs - authoritativeNow) / 1000));
  }, [timer, clockOffsetMs, tick]);

  if (!timer || !timer.stage_number) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#060b18] px-3 py-2 text-xs text-slate-400">
        <Clock className="h-4 w-4 text-slate-500" />
        <span>No active stage timer</span>
      </div>
    );
  }

  const isPaused = timer.stage_status === 'paused';
  const isLow = remainingSeconds > 0 && remainingSeconds <= 900 && !isPaused;

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 ${
        isPaused
          ? 'border-amber-500/40 bg-amber-500/10'
          : isLow
            ? 'border-rose-500/40 bg-rose-500/10'
            : 'border-sky-500/30 bg-[#060b18]'
      }`}
    >
      {isPaused ? (
        <PauseCircle className="h-5 w-5 text-amber-400" />
      ) : (
        <Clock className={`h-5 w-5 ${isLow ? 'text-rose-400' : 'text-sky-400'}`} />
      )}
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Stage {timer.stage_number} {isPaused ? 'Paused' : 'Remaining'}
        </p>
        <p className="font-mono text-xl font-bold tracking-tight tabular-nums text-slate-100">
          {formatSeconds(remainingSeconds)}
        </p>
      </div>
    </div>
  );
}
