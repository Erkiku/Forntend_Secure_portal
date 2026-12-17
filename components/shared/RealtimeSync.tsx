'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimeEventType } from '@/types';

const EVENTS: RealtimeEventType[] = [
  'HACKATHON_STARTED',
  'HACKATHON_PAUSED',
  'STAGE_ACTIVATED',
  'STAGE_PAUSED',
  'STAGE_COMPLETED',
  'CHALLENGE_RELEASED',
  'AI_LOCKDOWN_ACTIVATED',
  'TEAM_STATUS_UPDATED',
  'SUBMISSION_STATUS_UPDATED',
  'ANNOUNCEMENT_PUBLISHED',
];

export function RealtimeSync({
  hackathonId,
  onEvent,
}: {
  hackathonId: string | null | undefined;
  onEvent: (event: RealtimeEventType) => void;
}) {
  useEffect(() => {
    if (!hackathonId) return;

    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null;
    try {
      const supabase = createClient();
      channel = supabase.channel(`hackathon:${hackathonId}`);
      for (const evt of EVENTS) {
        channel.on('broadcast', { event: evt }, () => {
          onEvent(evt);
        });
      }
      channel.subscribe();
    } catch {
      // Env keys may be absent during initial build/preview
    }

    return () => {
      if (channel) {
        try {
          const supabase = createClient();
          void supabase.removeChannel(channel);
        } catch {
          // ignore cleanup failure
        }
      }
    };
  }, [hackathonId, onEvent]);

  return null;
}
