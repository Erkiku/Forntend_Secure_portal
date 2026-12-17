'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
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
  StatCard,
} from '@/components/ui';
import type { AIPromptLog, AuditLog, Violation } from '@/types';

interface SecurityFeedResponse {
  violations: Array<
    Violation & {
      profile?: { full_name: string; email: string } | null;
      team?: { team_name: string } | null;
    }
  >;
  workspace_events: Array<{
    id: string;
    event_type: string;
    metadata: Record<string, unknown>;
    created_at: string;
    profile?: { full_name: string; email: string } | null;
    team?: { team_name: string } | null;
  }>;
  ai_anomalies: Array<
    AIPromptLog & {
      profile?: { full_name: string; email: string } | null;
      team?: { team_name: string } | null;
    }
  >;
  audit_logs: Array<
    AuditLog & {
      admin?: { full_name: string; email: string; role: string } | null;
    }
  >;
}

export default function AdminSecurityMonitorPage() {
  const [data, setData] = useState<SecurityFeedResponse | null>(null);
  const [tab, setTab] = useState<'violations' | 'workspace' | 'ai' | 'audit'>('violations');
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    try {
      const res = await apiFetch<SecurityFeedResponse>('/api/admin/security');
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load security monitor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  async function reviewViolation(
    id: string,
    reviewStatus: 'warned' | 'dismissed' | 'flagged'
  ) {
    try {
      await apiFetch(`/api/admin/violations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ review_status: reviewStatus }),
      });
      await loadFeed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update violation.');
    }
  }

  const q = filterText.trim().toLowerCase();

  return (
    <AdminShell
      title="Security, Activity & Audit Monitor"
      headerRight={
        <Button
          variant="secondary"
          className="px-3 py-1.5 text-xs"
          onClick={() => void loadFeed()}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Feed
        </Button>
      }
    >
      {loading ? (
        <LoadingPanel label="Loading live security and activity telemetry..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}

          {data ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Browser Violations"
                  value={data.violations.length}
                  accent={data.violations.length > 0 ? 'warning' : 'success'}
                />
                <StatCard
                  label="Workspace Events"
                  value={data.workspace_events.length}
                  accent="info"
                />
                <StatCard
                  label="AI Anomalies / Rejects"
                  value={data.ai_anomalies.length}
                  accent={data.ai_anomalies.length > 0 ? 'danger' : 'default'}
                />
                <StatCard label="Admin Audit Entries" value={data.audit_logs.length} />
              </div>

              <Card>
                <CardHeader
                  title="Live Telemetry Stream"
                  subtitle="Inspect browser focus alerts, Cloud IDE commands, AI rejections, and admin audit logs"
                  action={
                    <div className="w-64">
                      <Input
                        placeholder="Filter by user, team, action..."
                        value={filterText}
                        onChange={(e) => setFilterText(e.target.value)}
                      />
                    </div>
                  }
                />

                <div className="mb-4 flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'violations', label: `Violations (${data.violations.length})` },
                      {
                        id: 'workspace',
                        label: `Workspace & Terminal (${data.workspace_events.length})`,
                      },
                      { id: 'ai', label: `AI Anomalies (${data.ai_anomalies.length})` },
                      { id: 'audit', label: `Audit Logs (${data.audit_logs.length})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                        tab === t.id
                          ? 'bg-sky-500 text-slate-950'
                          : 'border border-slate-800 bg-[#060b18] text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {tab === 'violations' ? (
                  data.violations.length === 0 ? (
                    <EmptyState
                      title="No Violations Recorded"
                      description="Browser focus and fullscreen telemetry appears here."
                    />
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {data.violations
                        .filter(
                          (v) =>
                            !q ||
                            (v.profile?.full_name ?? '').toLowerCase().includes(q) ||
                            (v.team?.team_name ?? '').toLowerCase().includes(q) ||
                            v.violation_type.toLowerCase().includes(q)
                        )
                        .map((v) => (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#060b18] p-3"
                          >
                            <div>
                              <p className="font-semibold text-slate-100">
                                {v.profile?.full_name ?? v.user_id}{' '}
                                <span className="text-slate-400">
                                  ({v.team?.team_name ?? 'No Team'})
                                </span>
                              </p>
                              <p className="mt-0.5 text-amber-300">
                                {v.violation_type} • {new Date(v.created_at).toLocaleString()}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <Badge
                                variant={
                                  v.review_status === 'flagged'
                                    ? 'danger'
                                    : v.review_status === 'dismissed'
                                      ? 'success'
                                      : 'warning'
                                }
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
                                variant="secondary"
                                className="px-2 py-1 text-[11px]"
                                onClick={() => void reviewViolation(v.id, 'warned')}
                              >
                                Warn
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
                        ))}
                    </div>
                  )
                ) : tab === 'workspace' ? (
                  data.workspace_events.length === 0 ? (
                    <EmptyState
                      title="No Workspace Activity"
                      description="IDE file saves, terminal executions, and ZIP exports appear here."
                    />
                  ) : (
                    <div className="space-y-2 text-xs">
                      {data.workspace_events
                        .filter(
                          (ev) =>
                            !q ||
                            (ev.team?.team_name ?? '').toLowerCase().includes(q) ||
                            (ev.profile?.full_name ?? '').toLowerCase().includes(q) ||
                            ev.event_type.toLowerCase().includes(q) ||
                            JSON.stringify(ev.metadata).toLowerCase().includes(q)
                        )
                        .map((ev) => (
                          <div
                            key={ev.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#060b18] p-3"
                          >
                            <div>
                              <span className="font-mono font-semibold text-sky-300">
                                {ev.event_type}
                              </span>{' '}
                              <span className="text-slate-300">
                                by {ev.profile?.full_name ?? 'System'} ({ev.team?.team_name ?? 'Team'})
                              </span>
                              <p className="mt-1 font-mono text-[11px] text-slate-400">
                                {JSON.stringify(ev.metadata)}
                              </p>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              {new Date(ev.created_at).toLocaleString()}
                            </span>
                          </div>
                        ))}
                    </div>
                  )
                ) : tab === 'ai' ? (
                  data.ai_anomalies.length === 0 ? (
                    <EmptyState
                      title="No AI Rejections or Failures"
                      description="Rejected post-lockdown, quota-exhausted, or failed AI calls appear here."
                    />
                  ) : (
                    <div className="space-y-2 text-xs">
                      {data.ai_anomalies.map((a) => (
                        <div
                          key={a.id}
                          className="rounded-lg border border-slate-800 bg-[#060b18] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-100">
                              {a.team?.team_name ?? a.team_id} • {a.profile?.full_name ?? a.user_id}
                            </span>
                            <Badge variant="danger">{a.status}</Badge>
                          </div>
                          <p className="mt-1 text-rose-400">{a.failure_reason ?? a.prompt_preview}</p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {new Date(a.created_at).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  )
                ) : data.audit_logs.length === 0 ? (
                  <EmptyState
                    title="No Audit Logs"
                    description="Every privileged organizer action appears here."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.audit_logs
                      .filter(
                        (l) =>
                          !q ||
                          l.action.toLowerCase().includes(q) ||
                          (l.admin?.email ?? '').toLowerCase().includes(q)
                      )
                      .map((log) => (
                        <div
                          key={log.id}
                          className="rounded-lg border border-slate-800 bg-[#060b18] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-sky-300">
                              {log.action}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {new Date(log.created_at).toLocaleString()}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-400">
                            Admin: {log.admin?.full_name ?? log.admin_id} ({log.admin?.role}) •{' '}
                            {log.entity_type}
                          </p>
                        </div>
                      ))}
                  </div>
                )}
              </Card>
            </>
          ) : null}
        </div>
      )}
    </AdminShell>
  );
}
