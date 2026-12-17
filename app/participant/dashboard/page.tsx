'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AIBudgetMeter,
  ParticipantShell,
} from '@/components/participant';
import {
  RealtimeSync,
  ServerCountdown,
  apiFetch,
} from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  LoadingPanel,
} from '@/components/ui';
import type {
  Announcement,
  Challenge,
  Hackathon,
  HackathonSettings,
  Profile,
  Registration,
  Stage,
  Team,
  TimerSnapshot,
} from '@/types';

interface DashboardData {
  profile: Profile;
  team: Team | null;
  members: Array<{
    id: string;
    member_role: string;
    profile?: { full_name: string; email: string } | null;
  }>;
  hackathon: Hackathon | null;
  settings: HackathonSettings | null;
  active_stage: Stage | null;
  timer: TimerSnapshot;
  ai_budget: {
    prompt_limit: number;
    prompts_used: number;
    prompts_remaining: number;
    ai_locked: boolean;
    ai_available: boolean;
  } | null;
  announcements: Announcement[];
  challenges: Challenge[];
}

export default function ParticipantDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [pendingReg, setPendingReg] = useState<Registration | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiFetch<DashboardData>('/api/participant/dashboard');
      setData(res);
      setPendingReg(null);
      setError(null);
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'REGISTRATION_NOT_APPROVED') {
        try {
          const regRes = await apiFetch<{ registration: Registration }>(
            '/api/registration/status'
          );
          setPendingReg(regRes.registration);
          setError(null);
          return;
        } catch {
          // Fall through to standard error display
        }
      }
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  return (
    <ParticipantShell
      title="Participant Dashboard"
      monitorFocus={Boolean(data && !pendingReg && !error)}
      headerRight={data ? <ServerCountdown timer={data.timer} /> : null}
    >
      <RealtimeSync
        hackathonId={data?.hackathon?.id}
        onEvent={() => {
          void loadDashboard();
        }}
      />

      {loading ? (
        <LoadingPanel label="Loading participant workspace..." />
      ) : pendingReg ? (
        <Card className="mx-auto max-w-xl">
          <CardHeader
            title="Registration Verification Status"
            subtitle={`Registration No: ${pendingReg.registration_number} • ${pendingReg.college_name}`}
            action={
              <Badge
                variant={
                  pendingReg.verification_status === 'pending' ? 'warning' : 'danger'
                }
              >
                {pendingReg.verification_status}
              </Badge>
            }
          />
          <p className="text-sm text-slate-300">
            {pendingReg.verification_status === 'pending'
              ? 'Your registration has been received and is awaiting organizer approval. Once approved, you can create or join a team and access the AI Gateway.'
              : pendingReg.rejection_reason ??
                'Your registration was rejected or suspended by an organizer.'}
          </p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => void loadDashboard()}>
              Refresh Approval Status
            </Button>
          </div>
        </Card>
      ) : error ? (
        <AlertBanner type="danger" title="Access Notice" message={error} />
      ) : data ? (
        <div className="space-y-6">
          {data.settings?.ai_locked ? (
            <AlertBanner
              type="danger"
              title="Stage 3 Global AI Lockdown Active"
              message="All portal AI endpoints are disabled. Complete the Reverse Hackathon challenge independently."
            />
          ) : null}

          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title={`Welcome, ${data.profile.full_name}`}
                subtitle={data.hackathon?.title ?? 'Limited-AI Hackathon'}
                action={
                  <Badge variant="info">
                    {data.settings?.global_event_status ?? 'DRAFT'}
                  </Badge>
                }
              />

              {data.team ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#060b18] p-3">
                    <div>
                      <p className="text-xs text-slate-400">Team</p>
                      <p className="text-sm font-semibold text-white">
                        {data.team.team_name}{' '}
                        <span className="ml-2 font-mono text-xs text-sky-400">
                          ({data.team.team_code})
                        </span>
                      </p>
                    </div>
                    <Badge variant={data.team.status === 'approved' ? 'success' : 'warning'}>
                      {data.team.status}
                    </Badge>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                      Team Members ({data.members.length})
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {data.members.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-lg border border-slate-800/70 bg-[#060b18]/80 px-3 py-2 text-xs"
                        >
                          <span className="text-slate-200">
                            {m.profile?.full_name ?? m.profile?.email ?? 'Member'}
                          </span>
                          <Badge variant={m.member_role === 'leader' ? 'info' : 'neutral'}>
                            {m.member_role}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState
                  title="No Team Assigned Yet"
                  description="Create a new team or join an existing team with an invite code in Team Workspace."
                  action={
                    <Link
                      href="/participant/workspace"
                      className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
                    >
                      Go to Team Workspace
                    </Link>
                  }
                />
              )}
            </Card>

            <div className="space-y-5">
              {data.ai_budget ? (
                <AIBudgetMeter
                  used={data.ai_budget.prompts_used}
                  limit={data.ai_budget.prompt_limit}
                  aiLocked={data.ai_budget.ai_locked}
                />
              ) : null}

              <Card>
                <CardHeader
                  title="Current Stage"
                  subtitle={
                    data.active_stage
                      ? `Stage ${data.active_stage.stage_number}: ${data.active_stage.title}`
                      : 'Waiting for organizer'
                  }
                />
                <p className="text-xs text-slate-400">
                  {data.active_stage?.description ??
                    'No stage is currently active. Check announcements below.'}
                </p>
              </Card>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Released Challenges"
                subtitle="Active stage problem statements"
                action={
                  <Link href="/participant/challenges" className="text-xs text-sky-400 hover:underline">
                    Open Challenge Center
                  </Link>
                }
              />
              {data.challenges.length === 0 ? (
                <EmptyState
                  title="No Challenges Released"
                  description="Challenges will appear here once published for the active stage."
                />
              ) : (
                <div className="space-y-3">
                  {data.challenges.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-lg border border-slate-800 bg-[#060b18] p-3.5"
                    >
                      <p className="text-sm font-semibold text-white">{ch.title}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                        {ch.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <CardHeader title="Latest Announcements" subtitle="Real-time organizer updates" />
              {data.announcements.length === 0 ? (
                <EmptyState
                  title="No Announcements"
                  description="Organizer announcements and constraint updates will appear here."
                />
              ) : (
                <div className="space-y-3">
                  {data.announcements.map((ann) => (
                    <div
                      key={ann.id}
                      className="rounded-lg border border-slate-800 bg-[#060b18] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">{ann.title}</p>
                        <span className="text-[11px] text-slate-500">
                          {new Date(ann.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">{ann.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}
    </ParticipantShell>
  );
}
