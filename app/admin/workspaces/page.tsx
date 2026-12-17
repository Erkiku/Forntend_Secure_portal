'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin';
import { apiFetch } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  LoadingPanel,
} from '@/components/ui';
import type { Workspace } from '@/types';

interface AdminWorkspaceRow extends Workspace {
  team?: { id: string; team_name: string; team_code: string; status: string } | null;
}

interface WorkspaceEventRow {
  id: string;
  team_id: string;
  event_type: string;
  created_at: string;
  metadata: Record<string, unknown>;
}

export default function AdminWorkspacesPage() {
  const [workspaces, setWorkspaces] = useState<AdminWorkspaceRow[]>([]);
  const [events, setEvents] = useState<WorkspaceEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspaces = useCallback(async () => {
    try {
      const res = await apiFetch<{
        workspaces: AdminWorkspaceRow[];
        recent_events: WorkspaceEventRow[];
      }>('/api/admin/workspaces');
      setWorkspaces(res.workspaces);
      setEvents(res.recent_events);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspaces.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  async function handleAction(
    id: string,
    action: 'stop' | 'start' | 'freeze' | 'unfreeze'
  ) {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/workspaces/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      await loadWorkspaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workspace action failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminShell title="Workspace Monitoring & Isolation">
      {loading ? (
        <LoadingPanel label="Loading team workspaces..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}

          <Card>
            <CardHeader
              title={`Active Team Workspaces (${workspaces.length})`}
              subtitle="Stop or freeze isolated team Cloud IDE runtimes"
            />

            {workspaces.length === 0 ? (
              <EmptyState
                title="No Workspaces Provisioned"
                description="Team Cloud IDE workspaces will appear here once teams launch them."
              />
            ) : (
              <div className="space-y-3">
                {workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#060b18] p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-white">
                          {ws.team?.team_name ?? ws.team_id}
                        </p>
                        <Badge variant="info">{ws.runtime_template}</Badge>
                        <Badge
                          variant={
                            ws.status === 'running'
                              ? 'success'
                              : ws.status === 'frozen'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {ws.status}
                        </Badge>
                      </div>
                      <p className="mt-1 font-mono text-xs text-slate-400">
                        Volume: {ws.storage_id} • Last Active:{' '}
                        {new Date(ws.last_active_at).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {ws.status === 'running' ? (
                        <Button
                          variant="secondary"
                          className="px-3 py-1.5 text-xs"
                          loading={busyId === ws.id}
                          onClick={() => void handleAction(ws.id, 'stop')}
                        >
                          Stop
                        </Button>
                      ) : ws.status === 'stopped' ? (
                        <Button
                          variant="primary"
                          className="px-3 py-1.5 text-xs"
                          loading={busyId === ws.id}
                          onClick={() => void handleAction(ws.id, 'start')}
                        >
                          Start
                        </Button>
                      ) : null}

                      {ws.status !== 'frozen' ? (
                        <Button
                          variant="danger"
                          className="px-3 py-1.5 text-xs"
                          loading={busyId === ws.id}
                          onClick={() => void handleAction(ws.id, 'freeze')}
                        >
                          Freeze (Read-Only)
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          className="px-3 py-1.5 text-xs"
                          loading={busyId === ws.id}
                          onClick={() => void handleAction(ws.id, 'unfreeze')}
                        >
                          Unfreeze
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Workspace Activity Events"
              subtitle="File saves, terminal executions, ZIP exports, and DB provisions"
            />
            {events.length === 0 ? (
              <EmptyState title="No Events" description="Workspace telemetry appears here." />
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#060b18] px-3 py-2"
                  >
                    <span className="font-mono text-sky-300">{ev.event_type}</span>
                    <span className="text-slate-400">
                      {JSON.stringify(ev.metadata).slice(0, 80)}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(ev.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </AdminShell>
  );
}
