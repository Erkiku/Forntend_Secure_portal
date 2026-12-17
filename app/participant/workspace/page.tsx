'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Code2, Cpu, FileBox, Globe, Terminal } from 'lucide-react';
import { ParticipantShell } from '@/components/participant';
import { apiFetch } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  Input,
  LoadingPanel,
} from '@/components/ui';
import type { Hackathon, RuntimeTemplate, Team, Workspace } from '@/types';

interface TeamInfo {
  team: Team | null;
  members: Array<{
    id: string;
    user_id: string;
    member_role: string;
    joined_at: string;
    profile?: { id: string; full_name: string; email: string; college?: string | null } | null;
  }>;
}

const TEMPLATES: Array<{
  id: RuntimeTemplate;
  name: string;
  desc: string;
  icon: typeof Globe;
}> = [
  {
    id: 'web-html',
    name: 'HTML / CSS / JS Web',
    desc: 'Instant browser preview + frontend starter',
    icon: Globe,
  },
  {
    id: 'node-express',
    name: 'Node.js + Express',
    desc: 'Backend API server with Node test runner',
    icon: Terminal,
  },
  {
    id: 'nextjs',
    name: 'Next.js / TypeScript',
    desc: 'Full-stack React & TypeScript workspace',
    icon: Code2,
  },
  {
    id: 'python-flask',
    name: 'Python + Flask',
    desc: 'Python 3 runtime with unittest & Flask',
    icon: Cpu,
  },
  {
    id: 'blank',
    name: 'Blank Workspace',
    desc: 'Clean empty workspace for custom setups',
    icon: FileBox,
  },
];

export default function ParticipantWorkspacePage() {
  const [teamInfo, setTeamInfo] = useState<TeamInfo | null>(null);
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [teamName, setTeamName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [provisioning, setProvisioning] = useState<RuntimeTemplate | null>(null);
  const [switchCandidate, setSwitchCandidate] = useState<RuntimeTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [teamRes, dashRes] = await Promise.all([
        apiFetch<TeamInfo>('/api/participant/team'),
        apiFetch<{ hackathon: Hackathon | null }>('/api/participant/dashboard'),
      ]);
      setTeamInfo(teamRes);
      setHackathon(dashRes.hackathon);

      if (teamRes.team) {
        const wsRes = await apiFetch<{ workspace: Workspace | null }>('/api/workspaces/me');
        setWorkspace(wsRes.workspace);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/participant/team', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          hackathon_id: hackathon.id,
          team_name: teamName,
        }),
      });
      setNotice('Team created! Now choose a Cloud IDE runtime template below.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create team.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinTeam(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/participant/team', {
        method: 'POST',
        body: JSON.stringify({
          action: 'join',
          team_code: inviteCode,
        }),
      });
      setNotice('Joined team successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join team.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProvisionWorkspace(template: RuntimeTemplate) {
    setProvisioning(template);
    setError(null);
    try {
      const res = await apiFetch<{ workspace: Workspace }>('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({ runtime_template: template }),
      });
      setWorkspace(res.workspace);
      setNotice(`Isolated ${template} Cloud IDE provisioned!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to provision workspace.');
    } finally {
      setProvisioning(null);
    }
  }

  async function handleConfirmSwitch() {
    if (!switchCandidate) return;
    setProvisioning(switchCandidate);
    setError(null);
    try {
      const res = await apiFetch<{ workspace: Workspace }>('/api/workspaces/template', {
        method: 'PATCH',
        body: JSON.stringify({
          runtime_template: switchCandidate,
          reset_files: true,
        }),
      });
      setWorkspace(res.workspace);
      setSwitchCandidate(null);
      setNotice(`Workspace runtime switched to ${res.workspace.runtime_template}!`);
    } catch (err) {
      setSwitchCandidate(null);
      setError(err instanceof Error ? err.message : 'Failed to switch template.');
    } finally {
      setProvisioning(null);
    }
  }

  return (
    <ParticipantShell title="Team & Cloud Workspace">
      {loading ? (
        <LoadingPanel label="Loading team workspace..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}
          {notice ? <AlertBanner type="success" message={notice} /> : null}

          {teamInfo?.team ? (
            <>
              <Card>
                <CardHeader
                  title={teamInfo.team.team_name}
                  subtitle={`Invite Code: ${teamInfo.team.team_code}`}
                  action={
                    <Badge variant={teamInfo.team.status === 'approved' ? 'success' : 'warning'}>
                      {teamInfo.team.status}
                    </Badge>
                  }
                />

                <div className="grid gap-2 sm:grid-cols-2">
                  {teamInfo.members.map((member) => (
                    <div
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#060b18] px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-slate-100">
                          {member.profile?.full_name ?? 'Participant'}
                        </p>
                        <p className="text-xs text-slate-400">{member.profile?.email}</p>
                      </div>
                      <Badge variant={member.member_role === 'leader' ? 'info' : 'neutral'}>
                        {member.member_role}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>

              {workspace ? (
                <Card className="border-sky-500/30">
                  <CardHeader
                    title="Isolated Cloud IDE Ready"
                    subtitle={`Storage: ${workspace.storage_id} • Active Runtime: ${workspace.runtime_template}`}
                    action={
                      <Badge variant={workspace.status === 'running' ? 'success' : 'warning'}>
                        {workspace.status}
                      </Badge>
                    }
                  />
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href="/participant/ide"
                      className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      <Code2 className="h-4 w-4" />
                      Open Browser Cloud IDE
                    </Link>
                  </div>
                </Card>
              ) : null}

              <Card>
                <CardHeader
                  title={workspace ? 'Switch Runtime Template' : 'Start Building in the Cloud'}
                  subtitle={
                    workspace
                      ? 'Change your IDE runtime from Web Development to Node.js, Next.js, Python, or Blank.'
                      : 'Select a runtime template to provision your team’s isolated IDE, terminal, and storage.'
                  }
                />
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  {TEMPLATES.map((tpl) => {
                    const Icon = tpl.icon;
                    const isCurrent = workspace?.runtime_template === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className={`flex flex-col justify-between rounded-xl border p-4 ${
                          isCurrent
                            ? 'border-sky-500/60 bg-sky-500/10'
                            : 'border-slate-800 bg-[#060b18]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <Icon className="h-5 w-5 text-sky-400" />
                            {isCurrent ? <Badge variant="info">Active</Badge> : null}
                          </div>
                          <h3 className="mt-3 text-sm font-semibold text-white">{tpl.name}</h3>
                          <p className="mt-1 text-xs text-slate-400">{tpl.desc}</p>
                        </div>
                        <Button
                          variant={isCurrent ? 'secondary' : 'primary'}
                          className="mt-4 w-full py-1.5 text-xs"
                          loading={provisioning === tpl.id}
                          disabled={Boolean(provisioning) || isCurrent}
                          onClick={() => {
                            if (workspace) {
                              setSwitchCandidate(tpl.id);
                            } else {
                              void handleProvisionWorkspace(tpl.id);
                            }
                          }}
                        >
                          {isCurrent
                            ? 'Current Runtime'
                            : workspace
                              ? 'Switch Runtime'
                              : 'Provision IDE'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              <Card>
                <CardHeader
                  title="Create a New Team"
                  subtitle="You will become the team leader and receive a 20-prompt shared AI budget."
                />
                <form onSubmit={handleCreateTeam} className="space-y-4">
                  <Input
                    label="Team Name"
                    required
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="Binary Builders"
                  />
                  <Button type="submit" loading={submitting} disabled={!hackathon}>
                    Create Team
                  </Button>
                </form>
              </Card>

              <Card>
                <CardHeader
                  title="Join Existing Team"
                  subtitle="Enter the team invite code provided by your team leader."
                />
                <form onSubmit={handleJoinTeam} className="space-y-4">
                  <Input
                    label="Team Invite Code"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="HACK-1A2B3C"
                  />
                  <Button type="submit" variant="secondary" loading={submitting}>
                    Join Team
                  </Button>
                </form>
              </Card>
            </div>
          )}

          <ConfirmDialog
            open={Boolean(switchCandidate)}
            title="Switch Cloud IDE Runtime?"
            description="Switching runtime templates replaces the current starter files in your workspace with the new template's starter files."
            confirmLabel="Switch Runtime"
            variant="primary"
            loading={Boolean(provisioning)}
            onConfirm={() => void handleConfirmSwitch()}
            onCancel={() => setSwitchCandidate(null)}
          />
        </div>
      )}
    </ParticipantShell>
  );
}
