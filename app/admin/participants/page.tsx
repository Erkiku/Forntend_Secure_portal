'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, X } from 'lucide-react';
import { AdminShell } from '@/components/admin';
import { apiFetch } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingPanel,
} from '@/components/ui';
import type {
  AIPatchProposal,
  AIPromptLog,
  Profile,
  Registration,
  Submission,
  Team,
  Violation,
  Workspace,
} from '@/types';

interface ParticipantRow {
  id: string;
  user_id: string;
  registration_number: string;
  roll_number: string;
  academic_year: string;
  college_name: string;
  verification_status: 'pending' | 'approved' | 'rejected' | 'suspended';
  created_at: string;
  profile?: {
    id: string;
    full_name: string;
    email: string;
    phone?: string | null;
    is_suspended: boolean;
  } | null;
}

interface ParticipantActivityPayload {
  profile: Profile;
  registration: Registration | null;
  team: Team | null;
  member_role: string | null;
  workspace: Workspace | null;
  workspace_events: Array<{
    id: string;
    event_type: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }>;
  ai_prompt_logs: AIPromptLog[];
  ai_patch_proposals: AIPatchProposal[];
  violations: Violation[];
  submissions: Array<Submission & { stage?: { stage_number: number; title: string } | null }>;
}

const STATUS_FILTERS: Array<'all' | 'pending' | 'approved' | 'rejected' | 'suspended'> = [
  'all',
  'pending',
  'approved',
  'rejected',
  'suspended',
];

export default function AdminParticipantsPage() {
  const [rows, setRows] = useState<ParticipantRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionUserId, setActionUserId] = useState<string | null>(null);
  const [confirmSuspend, setConfirmSuspend] = useState<{
    userId: string;
    suspend: boolean;
  } | null>(null);

  // Activity inspector modal state
  const [inspectingUserId, setInspectingUserId] = useState<string | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityData, setActivityData] = useState<ParticipantActivityPayload | null>(null);
  const [activityTab, setActivityTab] = useState<
    'workspace' | 'ai' | 'violations' | 'submissions'
  >('workspace');

  const [error, setError] = useState<string | null>(null);

  const loadParticipants = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      params.set('pageSize', '100');

      const res = await apiFetch<{
        participants: ParticipantRow[];
        pagination: { total: number };
      }>(`/api/admin/participants?${params.toString()}`);

      setRows(res.participants);
      setTotalCount(res.pagination.total);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load participants.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadParticipants();
  }, [loadParticipants]);

  async function openActivityInspector(userId: string) {
    setInspectingUserId(userId);
    setActivityLoading(true);
    setActivityData(null);
    try {
      const res = await apiFetch<ParticipantActivityPayload>(
        `/api/admin/participants/${userId}/activity`
      );
      setActivityData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load participant activity.');
      setInspectingUserId(null);
    } finally {
      setActivityLoading(false);
    }
  }

  async function handleDecision(userId: string, action: 'approve' | 'reject') {
    setActionUserId(userId);
    setError(null);
    try {
      await apiFetch(`/api/admin/participants/${userId}/${action}`, {
        method: 'PATCH',
        body: action === 'reject' ? JSON.stringify({ reason: 'Verification denied' }) : undefined,
      });
      await loadParticipants();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionUserId(null);
    }
  }

  async function handleSuspendToggle() {
    if (!confirmSuspend) return;
    setActionUserId(confirmSuspend.userId);
    try {
      await apiFetch(`/api/admin/participants/${confirmSuspend.userId}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ suspend: confirmSuspend.suspend }),
      });
      setConfirmSuspend(null);
      await loadParticipants();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suspend update failed.');
      setConfirmSuspend(null);
    } finally {
      setActionUserId(null);
    }
  }

  async function reviewViolation(
    violationId: string,
    reviewStatus: 'warned' | 'dismissed' | 'flagged'
  ) {
    try {
      await apiFetch(`/api/admin/violations/${violationId}`, {
        method: 'PATCH',
        body: JSON.stringify({ review_status: reviewStatus }),
      });
      if (inspectingUserId) {
        await openActivityInspector(inspectingUserId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review violation.');
    }
  }

  return (
    <AdminShell title="Participants & Activity Inspector">
      <div className="space-y-5">
        {error ? <AlertBanner type="danger" message={error} /> : null}

        <Card>
          <CardHeader
            title={`All Registrations (${totalCount})`}
            subtitle="Search, approve, suspend, or inspect full 360° participant telemetry"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1">
                  {STATUS_FILTERS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition ${
                        statusFilter === st
                          ? 'bg-sky-500 text-slate-950'
                          : 'border border-slate-800 bg-[#060b18] text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <div className="w-60">
                  <Input
                    placeholder="Search name, email, reg no..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
            }
          />

          {loading ? (
            <LoadingPanel label="Loading participants..." />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No Participants Found"
              description="No registrations match your current filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-4">Name / Email</th>
                    <th className="py-2.5 pr-4">Reg / Roll / Year</th>
                    <th className="py-2.5 pr-4">College</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {rows.map((r) => {
                    const suspended = Boolean(r.profile?.is_suspended);
                    return (
                      <tr key={r.id}>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-slate-100">
                            {r.profile?.full_name ?? 'Unknown'}
                          </p>
                          <p className="text-slate-400">{r.profile?.email}</p>
                        </td>
                        <td className="py-3 pr-4 font-mono text-slate-300">
                          {r.registration_number} / {r.roll_number} ({r.academic_year})
                        </td>
                        <td className="py-3 pr-4 text-slate-300">{r.college_name}</td>
                        <td className="py-3 pr-4">
                          <Badge
                            variant={
                              r.verification_status === 'approved'
                                ? 'success'
                                : r.verification_status === 'pending'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {r.verification_status}
                          </Badge>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <Button
                              variant="secondary"
                              className="px-2.5 py-1 text-xs"
                              onClick={() => void openActivityInspector(r.user_id)}
                            >
                              <Activity className="h-3 w-3" />
                              Inspect
                            </Button>

                            {r.verification_status === 'pending' ? (
                              <>
                                <Button
                                  variant="primary"
                                  className="px-2.5 py-1 text-xs"
                                  loading={actionUserId === r.user_id}
                                  onClick={() => handleDecision(r.user_id, 'approve')}
                                >
                                  Approve
                                </Button>
                                <Button
                                  variant="danger"
                                  className="px-2.5 py-1 text-xs"
                                  loading={actionUserId === r.user_id}
                                  onClick={() => handleDecision(r.user_id, 'reject')}
                                >
                                  Reject
                                </Button>
                              </>
                            ) : null}

                            <Button
                              variant="secondary"
                              className="px-2.5 py-1 text-xs"
                              onClick={() =>
                                setConfirmSuspend({
                                  userId: r.user_id,
                                  suspend: !suspended,
                                })
                              }
                            >
                              {suspended ? 'Restore' : 'Suspend'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* 360° Participant Activity Inspector Modal */}
        {inspectingUserId ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <Card className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden border-slate-700 p-0">
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#060b18] px-5 py-3.5">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    {activityData?.profile.full_name ?? 'Participant Activity'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {activityData?.profile.email} •{' '}
                    {activityData?.team
                      ? `Team: ${activityData.team.team_name} (${activityData.member_role})`
                      : 'No team assigned'}
                    {activityData?.workspace
                      ? ` • IDE: ${activityData.workspace.runtime_template} (${activityData.workspace.status})`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectingUserId(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {activityLoading ? (
                <LoadingPanel label="Loading 360° participant telemetry..." />
              ) : activityData ? (
                <>
                  <div className="flex flex-wrap gap-2 border-b border-slate-800 bg-[#0b132b] px-5 py-2.5 text-xs">
                    {(
                      [
                        {
                          id: 'workspace',
                          label: `Workspace & Terminal (${activityData.workspace_events.length})`,
                        },
                        {
                          id: 'ai',
                          label: `AI Prompts (${activityData.ai_prompt_logs.length}) / Patches (${activityData.ai_patch_proposals.length})`,
                        },
                        {
                          id: 'violations',
                          label: `Violations (${activityData.violations.length})`,
                        },
                        {
                          id: 'submissions',
                          label: `Submissions (${activityData.submissions.length})`,
                        },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActivityTab(t.id)}
                        className={`rounded-lg px-3 py-1.5 font-medium ${
                          activityTab === t.id
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-[#060b18] text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex-1 space-y-2.5 overflow-y-auto p-5 text-xs">
                    {activityTab === 'workspace' ? (
                      activityData.workspace_events.length === 0 ? (
                        <EmptyState
                          title="No Workspace Events"
                          description="No file saves, terminal executions, or DB provisions logged yet."
                        />
                      ) : (
                        activityData.workspace_events.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#060b18] p-3"
                          >
                            <div>
                              <span className="font-mono font-semibold text-sky-300">
                                {ev.event_type}
                              </span>
                              <p className="mt-1 font-mono text-[11px] text-slate-400">
                                {JSON.stringify(ev.metadata)}
                              </p>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              {new Date(ev.created_at).toLocaleString()}
                            </span>
                          </div>
                        ))
                      )
                    ) : activityTab === 'ai' ? (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <p className="font-semibold text-slate-300">AI Prompt Logs</p>
                          {activityData.ai_prompt_logs.length === 0 ? (
                            <p className="text-slate-500">No AI prompts sent by this user.</p>
                          ) : (
                            activityData.ai_prompt_logs.map((log) => (
                              <div
                                key={log.id}
                                className="rounded-lg border border-slate-800 bg-[#060b18] p-3"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <Badge
                                    variant={
                                      log.status === 'completed'
                                        ? 'success'
                                        : log.status === 'refunded'
                                          ? 'warning'
                                          : 'danger'
                                    }
                                  >
                                    {log.status}
                                  </Badge>
                                  <span className="text-[11px] text-slate-500">
                                    {log.prompt_tokens + log.completion_tokens} tokens •{' '}
                                    {new Date(log.created_at).toLocaleString()}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-slate-200">{log.prompt_preview}</p>
                                {log.failure_reason ? (
                                  <p className="mt-1 text-rose-400">{log.failure_reason}</p>
                                ) : null}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ) : activityTab === 'violations' ? (
                      activityData.violations.length === 0 ? (
                        <EmptyState
                          title="Clean Record"
                          description="No browser focus or fullscreen violations recorded."
                        />
                      ) : (
                        activityData.violations.map((v) => (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#060b18] p-3"
                          >
                            <div>
                              <p className="font-semibold text-amber-300">{v.violation_type}</p>
                              <p className="text-[11px] text-slate-500">
                                {new Date(v.created_at).toLocaleString()}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge
                                variant={v.review_status === 'flagged' ? 'danger' : 'warning'}
                              >
                                {v.review_status}
                              </Badge>
                              <Button
                                variant="secondary"
                                className="px-2 py-1 text-[11px]"
                                onClick={() => void reviewViolation(v.id, 'dismissed')}
                              >
                                Dismiss
                              </Button>
                              <Button
                                variant="danger"
                                className="px-2 py-1 text-[11px]"
                                onClick={() => void reviewViolation(v.id, 'flagged')}
                              >
                                Flag
                              </Button>
                            </div>
                          </div>
                        ))
                      )
                    ) : activityData.submissions.length === 0 ? (
                      <EmptyState
                        title="No Submissions"
                        description="No project submissions for this participant's team yet."
                      />
                    ) : (
                      activityData.submissions.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-lg border border-slate-800 bg-[#060b18] p-3"
                        >
                          <div className="flex items-center justify-between">
                            <p className="font-semibold text-white">{s.project_name}</p>
                            <Badge variant="success">{s.submission_status}</Badge>
                          </div>
                          <p className="mt-1 text-slate-400">
                            Stage {s.stage?.stage_number ?? '?'} •{' '}
                            {new Date(s.submitted_at).toLocaleString()}
                          </p>
                          <p className="mt-1 text-slate-300">{s.project_description}</p>
                        </div>
                      ))
                    )}
                  </div>
                </>
              ) : null}
            </Card>
          </div>
        ) : null}

        <ConfirmDialog
          open={Boolean(confirmSuspend)}
          title={confirmSuspend?.suspend ? 'Suspend Participant' : 'Restore Participant'}
          description={
            confirmSuspend?.suspend
              ? 'Suspending blocks this participant from logging in or calling any workspace/AI API.'
              : 'Restore access for this participant?'
          }
          confirmLabel={confirmSuspend?.suspend ? 'Suspend' : 'Restore'}
          variant={confirmSuspend?.suspend ? 'danger' : 'primary'}
          loading={Boolean(actionUserId)}
          onConfirm={handleSuspendToggle}
          onCancel={() => setConfirmSuspend(null)}
        />
      </div>
    </AdminShell>
  );
}
