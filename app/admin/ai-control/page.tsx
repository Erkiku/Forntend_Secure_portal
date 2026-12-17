'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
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
  StatCard,
} from '@/components/ui';
import type { AIPromptLog, Hackathon, HackathonSettings } from '@/types';

interface AnalyticsData {
  team_budgets: Array<{
    team_id: string;
    prompt_limit: number;
    prompts_used: number;
    token_limit?: number;
    tokens_used?: number;
    team?: { team_name: string; team_code: string; status: string } | null;
  }>;
  summary: {
    total_logs: number;
    completed: number;
    failed: number;
    refunded: number;
    rejected_lockdown: number;
    rejected_quota: number;
  };
  recent_logs: AIPromptLog[];
}

export default function AdminAIControlPage() {
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [settings, setSettings] = useState<HackathonSettings | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [reason, setReason] = useState('Global Stage 3 or emergency AI lockdown');
  const [confirmAction, setConfirmAction] = useState<'lock' | 'unlock' | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAIControl = useCallback(async () => {
    try {
      const [overview, aiData] = await Promise.all([
        apiFetch<{ hackathon: Hackathon | null; settings: HackathonSettings | null }>(
          '/api/admin/overview'
        ),
        apiFetch<AnalyticsData>('/api/admin/ai/analytics'),
      ]);
      setHackathon(overview.hackathon);
      setSettings(overview.settings);
      setAnalytics(aiData);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAIControl();
  }, [loadAIControl]);

  async function executeLockdownAction() {
    if (!hackathon || !confirmAction) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/admin/ai/lockdown', {
        method: 'POST',
        body: JSON.stringify({
          hackathon_id: hackathon.id,
          reason,
          unlock: confirmAction === 'unlock',
        }),
      });
      setConfirmAction(null);
      await loadAIControl();
    } catch (err) {
      setConfirmAction(null);
      setError(err instanceof Error ? err.message : 'Failed to update lockdown state.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell title="AI Control & Global Lockdown">
      {loading ? (
        <LoadingPanel label="Loading AI telemetry..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}

          <Card className="border-rose-500/30">
            <CardHeader
              title="Global AI Lockdown Switch"
              subtitle="Immediately rejects all portal AI gateway endpoints across every team. Emergency unlock requires Super Admin."
              action={
                <Badge variant={settings?.ai_locked ? 'danger' : 'success'}>
                  {settings?.ai_locked ? 'LOCKED' : 'ENABLED'}
                </Badge>
              }
            />
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[240px] flex-1">
                <Input
                  label="Audited Reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
              {!settings?.ai_locked ? (
                <Button
                  variant="danger"
                  disabled={!hackathon}
                  onClick={() => setConfirmAction('lock')}
                >
                  <Lock className="h-4 w-4" />
                  Trigger Global AI Lockdown
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  disabled={!hackathon || settings.global_event_status === 'STAGE_3_ACTIVE'}
                  onClick={() => setConfirmAction('unlock')}
                >
                  <Unlock className="h-4 w-4" />
                  Emergency Unlock (Super Admin)
                </Button>
              )}
            </div>
          </Card>

          {analytics ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Completed Requests" value={analytics.summary.completed} accent="success" />
                <StatCard label="Refunded Failures" value={analytics.summary.refunded} accent="warning" />
                <StatCard
                  label="Rejected (Lockdown)"
                  value={analytics.summary.rejected_lockdown}
                  accent="danger"
                />
                <StatCard label="Rejected (Quota)" value={analytics.summary.rejected_quota} />
              </div>

              <Card>
                <CardHeader
                  title="Team-Wise Prompt & Token Consumption"
                  subtitle="Shared team budget across Stage 1 and Stage 2"
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-2 pr-4">Team</th>
                        <th className="py-2 pr-4">Prompts Used / Limit</th>
                        <th className="py-2 pr-4">Remaining</th>
                        <th className="py-2">Tokens Used / Limit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {analytics.team_budgets.map((b) => (
                        <tr key={b.team_id}>
                          <td className="py-2.5 pr-4 font-medium text-slate-100">
                            {b.team?.team_name ?? b.team_id}
                          </td>
                          <td className="py-2.5 pr-4 font-mono">
                            {b.prompts_used} / {b.prompt_limit}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-sky-400">
                            {Math.max(0, b.prompt_limit - b.prompts_used)}
                          </td>
                          <td className="py-2.5 font-mono text-slate-300">
                            {(b.tokens_used ?? 0).toLocaleString()} /{' '}
                            {(b.token_limit ?? 20000).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card>
                <CardHeader title="Recent AI Gateway Requests" subtitle="Latest 200 gateway calls" />
                {analytics.recent_logs.length === 0 ? (
                  <EmptyState title="No AI Logs" description="AI gateway request logs appear here." />
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1 text-xs">
                    {analytics.recent_logs.map((log) => (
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
                        <p className="mt-1 text-slate-200">{log.prompt_preview}</p>
                        {log.failure_reason ? (
                          <p className="mt-1 text-rose-400">{log.failure_reason}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          ) : null}

          <ConfirmDialog
            open={Boolean(confirmAction)}
            title={
              confirmAction === 'lock'
                ? 'Confirm Global AI Lockdown'
                : 'Confirm Super Admin Emergency Unlock'
            }
            description={
              confirmAction === 'lock'
                ? 'Every team will immediately lose access to portal AI endpoints.'
                : 'Re-enable portal AI endpoints? Only allowed before Stage 3 and strictly audited.'
            }
            confirmLabel={confirmAction === 'lock' ? 'Lock All AI Endpoints' : 'Emergency Unlock'}
            variant={confirmAction === 'lock' ? 'danger' : 'primary'}
            loading={busy}
            onConfirm={executeLockdownAction}
            onCancel={() => setConfirmAction(null)}
          />
        </div>
      )}
    </AdminShell>
  );
}
