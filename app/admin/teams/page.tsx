'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sliders, X } from 'lucide-react';
import { AdminShell } from '@/components/admin';
import { apiFetch } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  LoadingPanel,
} from '@/components/ui';
import type { Hackathon, TeamStatus } from '@/types';

interface TeamRow {
  id: string;
  team_name: string;
  team_code: string;
  status: TeamStatus;
  members?: Array<{
    id: string;
    user_id: string;
    member_role: string;
    profile?: { full_name: string; email: string } | null;
  }>;
  budget?:
    | Array<{
        prompt_limit: number;
        prompts_used: number;
        token_limit?: number;
        tokens_used?: number;
        max_output_tokens_per_request?: number;
        max_requests_per_minute?: number;
        enabled?: boolean;
      }>
    | {
        prompt_limit: number;
        prompts_used: number;
        token_limit?: number;
        tokens_used?: number;
        max_output_tokens_per_request?: number;
        max_requests_per_minute?: number;
        enabled?: boolean;
      }
    | null;
}

export default function AdminTeamsPage() {
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Create team form
  const [newTeamName, setNewTeamName] = useState('');
  const [leaderId, setLeaderId] = useState('');

  // Quota modal state
  const [quotaTeam, setQuotaTeam] = useState<TeamRow | null>(null);
  const [quotaForm, setQuotaForm] = useState({
    prompt_limit: 20,
    token_limit: 20000,
    max_output_tokens_per_request: 2000,
    max_requests_per_minute: 5,
    enabled: true,
    reason: 'Organizer quota configuration',
  });

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTeams = useCallback(async () => {
    try {
      const [teamRes, ovRes] = await Promise.all([
        apiFetch<{ teams: TeamRow[] }>('/api/admin/teams'),
        apiFetch<{ hackathon: Hackathon | null }>('/api/admin/overview'),
      ]);
      setTeams(teamRes.teams);
      setHackathon(ovRes.hackathon);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teams.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams]);

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon) return;
    setUpdatingId('create');
    setError(null);
    try {
      await apiFetch('/api/admin/teams', {
        method: 'POST',
        body: JSON.stringify({
          hackathon_id: hackathon.id,
          team_name: newTeamName,
          leader_id: leaderId,
        }),
      });
      setNewTeamName('');
      setLeaderId('');
      setNotice('Team created with 20-prompt shared AI budget.');
      await loadTeams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Team creation failed.');
    } finally {
      setUpdatingId(null);
    }
  }

  async function updateStatus(teamId: string, status: TeamStatus) {
    setUpdatingId(teamId);
    try {
      await apiFetch(`/api/admin/teams/${teamId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadTeams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team.');
    } finally {
      setUpdatingId(null);
    }
  }

  function openQuotaModal(team: TeamRow) {
    const b = Array.isArray(team.budget) ? team.budget[0] : team.budget;
    setQuotaTeam(team);
    setQuotaForm({
      prompt_limit: b?.prompt_limit ?? 20,
      token_limit: b?.token_limit ?? 20000,
      max_output_tokens_per_request: b?.max_output_tokens_per_request ?? 2000,
      max_requests_per_minute: b?.max_requests_per_minute ?? 5,
      enabled: b?.enabled ?? true,
      reason: 'Organizer quota configuration',
    });
  }

  async function saveQuota(e: React.FormEvent) {
    e.preventDefault();
    if (!quotaTeam) return;
    setUpdatingId(quotaTeam.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/teams/${quotaTeam.id}/quota`, {
        method: 'PATCH',
        body: JSON.stringify(quotaForm),
      });
      setQuotaTeam(null);
      setNotice(`AI quota updated for ${quotaTeam.team_name}.`);
      await loadTeams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quota update failed.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <AdminShell title="Teams & AI Quota Management">
      <div className="space-y-6">
        {error ? <AlertBanner type="danger" message={error} /> : null}
        {notice ? <AlertBanner type="success" message={notice} /> : null}

        <Card>
          <CardHeader
            title="Create Team Manually"
            subtitle="Provision a team and initialize its shared AI budget"
          />
          <form onSubmit={handleCreateTeam} className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Team Name"
              required
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              placeholder="Team Quantum"
            />
            <Input
              label="Leader User UUID"
              required
              value={leaderId}
              onChange={(e) => setLeaderId(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            />
            <div className="flex items-end">
              <Button
                type="submit"
                loading={updatingId === 'create'}
                disabled={!hackathon}
                className="w-full"
              >
                Create Team
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title={`Registered Teams (${teams.length})`} subtitle="Manage approvals, blocks, and prompt/token quotas" />
          {loading ? (
            <LoadingPanel label="Loading teams..." />
          ) : teams.length === 0 ? (
            <EmptyState title="No Teams Created" description="Teams will appear here once created." />
          ) : (
            <div className="space-y-3">
              {teams.map((t) => {
                const budgetObj = Array.isArray(t.budget) ? t.budget[0] : t.budget;
                return (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#060b18] p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-white">{t.team_name}</p>
                        <span className="font-mono text-xs text-sky-400">{t.team_code}</span>
                        <Badge
                          variant={
                            t.status === 'approved'
                              ? 'success'
                              : t.status === 'pending'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {t.status}
                        </Badge>
                        {budgetObj?.enabled === false ? (
                          <Badge variant="danger">AI Disabled</Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Members: {t.members?.length ?? 0} • Prompts:{' '}
                        {budgetObj?.prompts_used ?? 0}/{budgetObj?.prompt_limit ?? 20} • Tokens:{' '}
                        {(budgetObj?.tokens_used ?? 0).toLocaleString()}/
                        {(budgetObj?.token_limit ?? 20000).toLocaleString()}
                      </p>
                      {t.members?.length ? (
                        <p className="mt-1 text-[11px] text-slate-500">
                          {t.members
                            .map((m) => `${m.profile?.full_name ?? m.user_id} (${m.member_role})`)
                            .join(', ')}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        className="px-3 py-1.5 text-xs"
                        onClick={() => openQuotaModal(t)}
                      >
                        <Sliders className="h-3.5 w-3.5" />
                        Configure AI Quota
                      </Button>

                      {t.status !== 'approved' ? (
                        <Button
                          variant="primary"
                          className="px-3 py-1.5 text-xs"
                          loading={updatingId === t.id}
                          onClick={() => updateStatus(t.id, 'approved')}
                        >
                          Approve
                        </Button>
                      ) : null}
                      {t.status !== 'blocked' ? (
                        <Button
                          variant="danger"
                          className="px-3 py-1.5 text-xs"
                          loading={updatingId === t.id}
                          onClick={() => updateStatus(t.id, 'blocked')}
                        >
                          Block
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          className="px-3 py-1.5 text-xs"
                          loading={updatingId === t.id}
                          onClick={() => updateStatus(t.id, 'approved')}
                        >
                          Unblock
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {quotaTeam ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <Card className="w-full max-w-lg border-slate-700">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Configure AI Quota — {quotaTeam.team_name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Super Admin authorization required; every change is audited.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuotaTeam(null)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={saveQuota} className="space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Prompt Limit"
                    type="number"
                    min={0}
                    max={500}
                    required
                    value={quotaForm.prompt_limit}
                    onChange={(e) =>
                      setQuotaForm((p) => ({ ...p, prompt_limit: Number(e.target.value) }))
                    }
                  />
                  <Input
                    label="Token Limit"
                    type="number"
                    min={0}
                    max={5000000}
                    required
                    value={quotaForm.token_limit}
                    onChange={(e) =>
                      setQuotaForm((p) => ({ ...p, token_limit: Number(e.target.value) }))
                    }
                  />
                  <Input
                    label="Max Output Tokens / Req"
                    type="number"
                    min={100}
                    max={16000}
                    required
                    value={quotaForm.max_output_tokens_per_request}
                    onChange={(e) =>
                      setQuotaForm((p) => ({
                        ...p,
                        max_output_tokens_per_request: Number(e.target.value),
                      }))
                    }
                  />
                  <Input
                    label="Max Requests / Minute"
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={quotaForm.max_requests_per_minute}
                    onChange={(e) =>
                      setQuotaForm((p) => ({
                        ...p,
                        max_requests_per_minute: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <label className="flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={quotaForm.enabled}
                    onChange={(e) =>
                      setQuotaForm((p) => ({ ...p, enabled: e.target.checked }))
                    }
                  />
                  Enable AI access for this team
                </label>

                <Input
                  label="Audit Reason"
                  required
                  value={quotaForm.reason}
                  onChange={(e) => setQuotaForm((p) => ({ ...p, reason: e.target.value }))}
                />

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="secondary" type="button" onClick={() => setQuotaTeam(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={updatingId === quotaTeam.id}>
                    Save Quota
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
