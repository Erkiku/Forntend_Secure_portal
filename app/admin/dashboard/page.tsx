'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/admin';
import { RealtimeSync, ServerCountdown, apiFetch } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  LoadingPanel,
  StatCard,
  Textarea,
} from '@/components/ui';
import type { EventState, Hackathon, HackathonSettings, Stage, TimerSnapshot } from '@/types';

interface OverviewResponse {
  hackathon: Hackathon | null;
  settings: HackathonSettings | null;
  active_stage: Stage | null;
  timer: TimerSnapshot;
  metrics: {
    total_registrations: number;
    approved_participants: number;
    pending_registrations: number;
    total_teams: number;
    active_teams: number;
    total_ai_requests: number;
    remaining_prompt_balance: number;
    total_tokens_used: number;
    submission_count: number;
    violation_count: number;
    total_workspaces: number;
    running_workspaces: number;
  };
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [configForm, setConfigForm] = useState({
    status: 'REGISTRATION_OPEN' as EventState,
    max_team_size: 4,
    default_prompt_limit: 20,
    ai_provider: 'gemini' as 'gemini' | 'openai',
    ai_model: 'gemini-2.5-flash',
    refund_failed_requests: true,
    allow_multiple_submissions: false,
    violation_warning_threshold: 3,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch<OverviewResponse>('/api/admin/overview');
      setData(res);
      if (res.hackathon) {
        setConfigForm({
          status: res.hackathon.status,
          max_team_size: res.hackathon.max_team_size,
          default_prompt_limit: res.hackathon.default_prompt_limit,
          ai_provider: res.hackathon.ai_provider,
          ai_model: res.hackathon.ai_model,
          refund_failed_requests: res.hackathon.refund_failed_requests,
          allow_multiple_submissions: res.hackathon.allow_multiple_submissions,
          violation_warning_threshold: res.hackathon.violation_warning_threshold,
        });
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleCreateHackathon(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/admin/hackathons', {
        method: 'POST',
        body: JSON.stringify({ title, description }),
      });
      setTitle('');
      setDescription('');
      setNotice('Hackathon created in DRAFT status.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create hackathon.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.hackathon) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/hackathons/${data.hackathon.id}`, {
        method: 'PATCH',
        body: JSON.stringify(configForm),
      });
      setNotice('Hackathon settings and lifecycle state updated.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.hackathon) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          hackathon_id: data.hackathon.id,
          title: annTitle,
          body: annBody,
        }),
      });
      setAnnTitle('');
      setAnnBody('');
      setNotice('Announcement broadcast live to all connected participants.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish announcement.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell
      title="Organizer Command Center"
      headerRight={data ? <ServerCountdown timer={data.timer} /> : null}
    >
      <RealtimeSync
        hackathonId={data?.hackathon?.id}
        onEvent={() => {
          void loadOverview();
        }}
      />

      {loading ? (
        <LoadingPanel label="Loading command center..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}
          {notice ? <AlertBanner type="success" message={notice} /> : null}

          {data?.settings?.ai_locked ? (
            <AlertBanner
              type="danger"
              title="Global AI Lockdown Active"
              message="All portal AI endpoints are currently rejecting participant requests."
            />
          ) : null}

          {data ? (
            <>
              {/* High-Level KPIs */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <StatCard
                  label="Registrations"
                  value={data.metrics.total_registrations}
                  hint={`${data.metrics.approved_participants} approved • ${data.metrics.pending_registrations} pending`}
                  accent="info"
                />
                <StatCard
                  label="Teams"
                  value={data.metrics.total_teams}
                  hint={`${data.metrics.active_teams} approved`}
                />
                <StatCard
                  label="Cloud Workspaces"
                  value={`${data.metrics.running_workspaces}/${data.metrics.total_workspaces}`}
                  hint="Running / provisioned"
                  accent="success"
                />
                <StatCard
                  label="AI Prompts"
                  value={data.metrics.total_ai_requests}
                  hint={`${data.metrics.remaining_prompt_balance} prompts left`}
                  accent="warning"
                />
                <StatCard
                  label="AI Tokens"
                  value={data.metrics.total_tokens_used.toLocaleString()}
                  hint="Total consumed"
                />
                <StatCard
                  label="Submissions / Alerts"
                  value={`${data.metrics.submission_count} / ${data.metrics.violation_count}`}
                  hint="Projects / Violations"
                  accent={data.metrics.violation_count > 0 ? 'danger' : 'success'}
                />
              </div>

              {/* Quick Command Links */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Link
                  href="/admin/participants"
                  className="rounded-xl border border-slate-800 bg-[#0b132b] p-3.5 text-xs transition hover:border-sky-500/50"
                >
                  <p className="font-semibold text-white">Inspect Participant Activity →</p>
                  <p className="mt-1 text-slate-400">
                    Approve registrations, inspect AI logs, terminal runs &amp; violations
                  </p>
                </Link>
                <Link
                  href="/admin/workspaces"
                  className="rounded-xl border border-slate-800 bg-[#0b132b] p-3.5 text-xs transition hover:border-sky-500/50"
                >
                  <p className="font-semibold text-white">Monitor Cloud IDEs →</p>
                  <p className="mt-1 text-slate-400">
                    View running team runtimes, stop or freeze workspaces read-only
                  </p>
                </Link>
                <Link
                  href="/admin/security"
                  className="rounded-xl border border-slate-800 bg-[#0b132b] p-3.5 text-xs transition hover:border-sky-500/50"
                >
                  <p className="font-semibold text-white">Security &amp; Audit Feed →</p>
                  <p className="mt-1 text-slate-400">
                    Review browser focus violations, anomalies &amp; immutable audit trail
                  </p>
                </Link>
                <Link
                  href="/admin/ai-control"
                  className="rounded-xl border border-slate-800 bg-[#0b132b] p-3.5 text-xs transition hover:border-rose-500/50"
                >
                  <p className="font-semibold text-white">Global AI Lockdown →</p>
                  <p className="mt-1 text-slate-400">
                    Emergency AI kill-switch, team prompt balances &amp; provider telemetry
                  </p>
                </Link>
              </div>

              {data.hackathon ? (
                <div className="grid gap-6 lg:grid-cols-2">
                  {/* Live Hackathon Configuration */}
                  <Card>
                    <CardHeader
                      title={`${data.hackathon.title} — Controls`}
                      subtitle="Configure event state, team size, AI provider, and safety policies"
                      action={
                        <Badge variant="info">
                          {data.settings?.global_event_status ?? data.hackathon.status}
                        </Badge>
                      }
                    />
                    <form onSubmit={handleSaveConfig} className="space-y-4 text-xs">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-slate-300">
                            Global Event State
                          </label>
                          <select
                            value={configForm.status}
                            onChange={(e) =>
                              setConfigForm((p) => ({
                                ...p,
                                status: e.target.value as EventState,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-700/80 bg-[#060b18] px-3 py-2 text-sm text-slate-100"
                          >
                            <option value="DRAFT">DRAFT</option>
                            <option value="REGISTRATION_OPEN">REGISTRATION_OPEN</option>
                            <option value="READY">READY</option>
                            <option value="STAGE_1_ACTIVE">STAGE_1_ACTIVE</option>
                            <option value="STAGE_1_PAUSED">STAGE_1_PAUSED</option>
                            <option value="STAGE_2_ACTIVE">STAGE_2_ACTIVE</option>
                            <option value="STAGE_2_PAUSED">STAGE_2_PAUSED</option>
                            <option value="STAGE_3_ACTIVE">STAGE_3_ACTIVE</option>
                            <option value="COMPLETED">COMPLETED</option>
                          </select>
                        </div>

                        <Input
                          label="Max Team Size"
                          type="number"
                          min={1}
                          max={10}
                          value={configForm.max_team_size}
                          onChange={(e) =>
                            setConfigForm((p) => ({
                              ...p,
                              max_team_size: Number(e.target.value),
                            }))
                          }
                        />

                        <Input
                          label="Default Prompt Limit"
                          type="number"
                          min={1}
                          max={100}
                          value={configForm.default_prompt_limit}
                          onChange={(e) =>
                            setConfigForm((p) => ({
                              ...p,
                              default_prompt_limit: Number(e.target.value),
                            }))
                          }
                        />

                        <Input
                          label="Violation Warning Threshold"
                          type="number"
                          min={1}
                          max={20}
                          value={configForm.violation_warning_threshold}
                          onChange={(e) =>
                            setConfigForm((p) => ({
                              ...p,
                              violation_warning_threshold: Number(e.target.value),
                            }))
                          }
                        />

                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-slate-300">
                            AI Provider
                          </label>
                          <select
                            value={configForm.ai_provider}
                            onChange={(e) =>
                              setConfigForm((p) => ({
                                ...p,
                                ai_provider: e.target.value as 'gemini' | 'openai',
                              }))
                            }
                            className="w-full rounded-lg border border-slate-700/80 bg-[#060b18] px-3 py-2 text-sm text-slate-100"
                          >
                            <option value="gemini">Google Gemini</option>
                            <option value="openai">OpenAI</option>
                          </select>
                        </div>

                        <Input
                          label="AI Model"
                          value={configForm.ai_model}
                          onChange={(e) =>
                            setConfigForm((p) => ({ ...p, ai_model: e.target.value }))
                          }
                        />
                      </div>

                      <div className="flex flex-wrap gap-5 pt-1 text-slate-300">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={configForm.refund_failed_requests}
                            onChange={(e) =>
                              setConfigForm((p) => ({
                                ...p,
                                refund_failed_requests: e.target.checked,
                              }))
                            }
                          />
                          Refund failed AI requests
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={configForm.allow_multiple_submissions}
                            onChange={(e) =>
                              setConfigForm((p) => ({
                                ...p,
                                allow_multiple_submissions: e.target.checked,
                              }))
                            }
                          />
                          Allow multiple submissions per stage
                        </label>
                      </div>

                      <Button type="submit" loading={busy}>
                        Save Event Configuration
                      </Button>
                    </form>
                  </Card>

                  {/* Live Announcement Broadcaster */}
                  <Card>
                    <CardHeader
                      title="Broadcast Live Announcement"
                      subtitle="Instantly pushes notifications to all connected participants"
                    />
                    <form onSubmit={handlePublishAnnouncement} className="space-y-3">
                      <Input
                        label="Title"
                        required
                        value={annTitle}
                        onChange={(e) => setAnnTitle(e.target.value)}
                        placeholder="Stage 2 Constraints Released"
                      />
                      <Textarea
                        label="Message"
                        required
                        rows={5}
                        value={annBody}
                        onChange={(e) => setAnnBody(e.target.value)}
                        placeholder="Details for teams..."
                      />
                      <Button type="submit" loading={busy}>
                        Publish Announcement
                      </Button>
                    </form>
                  </Card>
                </div>
              ) : (
                <Card>
                  <CardHeader
                    title="Initialize Hackathon Event"
                    subtitle="Super Admin: Create the hackathon container to configure stages and teams."
                  />
                  <form onSubmit={handleCreateHackathon} className="space-y-4">
                    <Input
                      label="Hackathon Title"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Technoriti 2026"
                    />
                    <Textarea
                      label="Description"
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Three-day engineering competition with 20-prompt limit..."
                    />
                    <Button type="submit" loading={busy}>
                      Create Hackathon
                    </Button>
                  </form>
                </Card>
              )}
            </>
          ) : null}
        </div>
      )}
    </AdminShell>
  );
}
