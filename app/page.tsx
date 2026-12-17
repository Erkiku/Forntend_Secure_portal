'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Cpu, Lock, ShieldCheck, Timer, Trophy, Users } from 'lucide-react';
import { ServerCountdown, apiFetch } from '@/components/shared';
import { Badge, Card } from '@/components/ui';
import type { Hackathon, HackathonSettings, Stage, TimerSnapshot } from '@/types';

interface PublicHackathonPayload {
  hackathon: Hackathon | null;
  settings: HackathonSettings | null;
  stages: Stage[];
  active_stage: Stage | null;
  timer: TimerSnapshot;
  stats: {
    total_registrations: number;
    total_teams: number;
  };
}

export default function LandingPage() {
  const [eventData, setEventData] = useState<PublicHackathonPayload | null>(null);

  useEffect(() => {
    void apiFetch<PublicHackathonPayload>('/api/public/hackathon')
      .then((res) => setEventData(res))
      .catch(() => undefined);
  }, []);

  const hackathon = eventData?.hackathon ?? null;
  const stages = eventData?.stages ?? [];
  const promptLimit = hackathon?.default_prompt_limit ?? 20;

  return (
    <div className="min-h-screen bg-[#060b18] text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#0b132b]/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight">
                {hackathon?.title ?? 'Limited-AI Hackathon'}
              </p>
              <p className="text-[11px] text-slate-400">Controlled Competition Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/admin/login"
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-sm font-medium text-rose-300 transition hover:border-rose-400/70 hover:bg-rose-500/20 hover:text-rose-200"
            >
              <Lock className="h-3.5 w-3.5" />
              Admin Login
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              Register
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14">
        <section className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info">
                3-Day Engineering Competition • {promptLimit} AI Prompts / Team
              </Badge>
              {hackathon ? (
                <Badge
                  variant={
                    hackathon.status === 'REGISTRATION_OPEN'
                      ? 'success'
                      : eventData?.settings?.ai_locked
                        ? 'danger'
                        : 'info'
                  }
                >
                  {eventData?.settings?.global_event_status ?? hackathon.status}
                </Badge>
              ) : null}
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
              {hackathon ? hackathon.title : 'Build with discipline. Ship under real constraints.'}
            </h1>

            <p className="text-base leading-relaxed text-slate-300">
              {hackathon?.description ??
                `A centralized competition portal enforcing a strict shared team budget of ${promptLimit} AI prompts across Stages 1 and 2, server-authoritative stage countdowns, and a mandatory global AI lockdown in Stage 3.`}
            </p>

            {eventData ? (
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-sky-400" />
                  {eventData.stats.total_registrations} Registered Participants •{' '}
                  {eventData.stats.total_teams} Teams
                </span>
                <span>Max Team Size: {hackathon?.max_team_size ?? 4}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
              >
                Register for {hackathon?.title ?? 'Hackathon'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0b132b] px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
              >
                Organizer / Judge / Team Login
              </Link>
            </div>
          </div>

          {eventData?.active_stage ? <ServerCountdown timer={eventData.timer} /> : null}
        </section>

        <section className="mt-14 grid gap-5 md:grid-cols-3">
          {stages.length > 0 ? (
            stages.map((s) => (
              <Card key={s.id}>
                <div className="flex items-center justify-between">
                  <Badge
                    variant={
                      s.stage_number === 1
                        ? 'info'
                        : s.stage_number === 2
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    Day {s.stage_number} • Stage {s.stage_number}
                  </Badge>
                  {s.stage_number === 1 ? (
                    <Cpu className="h-4 w-4 text-sky-400" />
                  ) : s.stage_number === 2 ? (
                    <Timer className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Lock className="h-4 w-4 text-rose-400" />
                  )}
                </div>
                <h2 className="mt-3 text-lg font-semibold text-white">{s.title}</h2>
                <p className="mt-2 text-sm text-slate-400">
                  {s.description ?? `Stage ${s.stage_number} (${s.duration_minutes} mins)`}
                </p>
                <p className="mt-3 text-xs font-medium text-slate-500">
                  Status: <span className="uppercase text-slate-300">{s.status}</span> •{' '}
                  {s.duration_minutes} mins
                </p>
              </Card>
            ))
          ) : (
            <>
              <Card>
                <div className="flex items-center justify-between">
                  <Badge variant="info">Day 1 • Stage 1</Badge>
                  <Cpu className="h-4 w-4 text-sky-400" />
                </div>
                <h2 className="mt-3 text-lg font-semibold text-white">Build in Public</h2>
                <p className="mt-2 text-sm text-slate-400">
                  Rapid prototyping, architecture, and database design using your team&apos;s shared
                  20-prompt AI gateway budget.
                </p>
              </Card>

              <Card>
                <div className="flex items-center justify-between">
                  <Badge variant="warning">Day 2 • Stage 2</Badge>
                  <Timer className="h-4 w-4 text-amber-400" />
                </div>
                <h2 className="mt-3 text-lg font-semibold text-white">Constraint Hackathon</h2>
                <p className="mt-2 text-sm text-slate-400">
                  Adapt to deprecated APIs, library swaps, and breaking schema requirements using
                  only the prompts remaining from Day 1.
                </p>
              </Card>

              <Card>
                <div className="flex items-center justify-between">
                  <Badge variant="danger">Day 3 • Stage 3</Badge>
                  <Lock className="h-4 w-4 text-rose-400" />
                </div>
                <h2 className="mt-3 text-lg font-semibold text-white">
                  Reverse Hackathon &amp; Surprise Test
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Mandatory global AI lockdown activates across all endpoints. Debug and optimize a
                  broken module purely on engineering fundamentals.
                </p>
              </Card>
            </>
          )}
        </section>

        <section className="mt-12 grid gap-5 md:grid-cols-2">
          <Card>
            <h3 className="text-base font-semibold text-white">Competition Rules &amp; Integrity</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-300">
              <li>• Shared {promptLimit}-prompt ceiling per team across all 3 days; never resets.</li>
              <li>• Server-authoritative deadlines enforced on all submission &amp; AI APIs.</li>
              <li>• Focus and fullscreen exit telemetry logged for organizer review.</li>
              <li>• One final submission per team per stage unless configured otherwise.</li>
            </ul>
          </Card>

          <Card>
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-sky-400" />
              <h3 className="text-base font-semibold text-white">Evaluation Criteria (100 pts)</h3>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm text-slate-300">
              <li>• Innovation — {hackathon?.scoring_weights?.innovation ?? 20}%</li>
              <li>• Code Quality — {hackathon?.scoring_weights?.code_quality ?? 20}%</li>
              <li>• Problem Solving — {hackathon?.scoring_weights?.problem_solving ?? 20}%</li>
              <li>• Engineering Skills — {hackathon?.scoring_weights?.engineering_skills ?? 25}%</li>
              <li>• AI Prompt Efficiency — {hackathon?.scoring_weights?.prompt_efficiency ?? 15}%</li>
            </ul>
          </Card>
        </section>
      </main>
    </div>
  );
}
