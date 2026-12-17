'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { ParticipantShell } from '@/components/participant';
import { RealtimeSync, ServerCountdown, apiFetch } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  LoadingPanel,
} from '@/components/ui';
import type { Challenge, TimerSnapshot } from '@/types';

export default function ParticipantChallengesPage() {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [timer, setTimer] = useState<TimerSnapshot | null>(null);
  const [hackathonId, setHackathonId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadChallenges = useCallback(async () => {
    try {
      const [challengeRes, stageRes, dashRes] = await Promise.all([
        apiFetch<{ challenges: Challenge[] }>('/api/challenges'),
        apiFetch<{ timer: TimerSnapshot }>('/api/participant/stage'),
        apiFetch<{ hackathon: { id: string } | null }>('/api/participant/dashboard'),
      ]);
      setChallenges(challengeRes.challenges);
      setTimer(stageRes.timer);
      setHackathonId(dashRes.hackathon?.id ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch challenges.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  return (
    <ParticipantShell
      title="Challenge Center"
      headerRight={<ServerCountdown timer={timer} />}
    >
      <RealtimeSync
        hackathonId={hackathonId}
        onEvent={() => {
          void loadChallenges();
        }}
      />

      {loading ? (
        <LoadingPanel label="Loading released challenges..." />
      ) : error ? (
        <AlertBanner type="danger" message={error} />
      ) : challenges.length === 0 ? (
        <EmptyState
          title="No Published Challenges Yet"
          description="Organizers have not released any challenges for the current stage."
        />
      ) : (
        <div className="space-y-5">
          {challenges.map((ch) => (
            <Card key={ch.id}>
              <CardHeader
                title={ch.title}
                subtitle={
                  ch.release_at
                    ? `Released ${new Date(ch.release_at).toLocaleString()}`
                    : 'Active stage challenge'
                }
                action={<Badge variant="info">Published</Badge>}
              />
              <p className="text-sm text-slate-300">{ch.description}</p>
              <div className="mt-4 rounded-lg border border-slate-800 bg-[#060b18] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Instructions
                </p>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-slate-200">
                  {ch.instructions}
                </pre>
              </div>
              {ch.documentation_url ? (
                <a
                  href={ch.documentation_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:underline"
                >
                  Open Updated Documentation
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </ParticipantShell>
  );
}
