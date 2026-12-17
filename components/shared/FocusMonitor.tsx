'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { apiFetch } from './api-client';
import type { ViolationType } from '@/types';

interface ViolationAck {
  violation_count: number;
  warning_threshold: number;
  escalation_level: 'warning' | 'final_warning' | 'flagged_for_review';
}

export function FocusMonitor({ enabled }: { enabled: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  const lastEventAt = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;

    const report = async (
      violationType: ViolationType,
      metadata: Record<string, unknown>
    ) => {
      const now = Date.now();
      if (now - lastEventAt.current < 4000) return; // debounce rapid blur/visibility pairs
      lastEventAt.current = now;

      try {
        const res = await apiFetch<ViolationAck>('/api/violations', {
          method: 'POST',
          body: JSON.stringify({
            violation_type: violationType,
            evidence_metadata: metadata,
          }),
        });

        if (res.escalation_level === 'warning') {
          setNotice(
            `Focus change recorded (${res.violation_count}/${res.warning_threshold}). Please stay on the competition portal.`
          );
        } else if (res.escalation_level === 'final_warning') {
          setNotice(
            `Final warning: ${res.violation_count}/${res.warning_threshold} focus changes logged.`
          );
        } else {
          setNotice(
            `Threshold reached (${res.violation_count}). Activity flagged for organizer review.`
          );
        }
      } catch {
        // Non-blocking telemetry
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void report('visibility_hidden', { visibilityState: document.visibilityState });
      }
    };

    const onBlur = () => {
      void report('window_blur', { event: 'window.blur' });
    };

    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        void report('fullscreen_exit', { event: 'fullscreenchange' });
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [enabled]);

  if (!notice) return null;

  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
        <span>{notice}</span>
      </div>
      <button
        type="button"
        onClick={() => setNotice(null)}
        className="text-amber-300 underline hover:text-amber-100"
      >
        Dismiss
      </button>
    </div>
  );
}
