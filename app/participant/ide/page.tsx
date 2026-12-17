'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CloudIDE } from '@/components/participant';
import { FocusMonitor, RealtimeSync, apiFetch } from '@/components/shared';
import { AlertBanner, EmptyState, LoadingPanel } from '@/components/ui';
import type { TimerSnapshot, Workspace, WorkspaceFileNode } from '@/types';

export default function ParticipantIDEPage() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [files, setFiles] = useState<WorkspaceFileNode[]>([]);
  const [timer, setTimer] = useState<TimerSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadIDE = useCallback(async () => {
    try {
      const [wsRes, stageRes] = await Promise.all([
        apiFetch<{ workspace: Workspace | null; files: WorkspaceFileNode[] }>(
          '/api/workspaces/me'
        ),
        apiFetch<{ timer: TimerSnapshot }>('/api/participant/stage'),
      ]);
      setWorkspace(wsRes.workspace);
      setFiles(wsRes.files);
      setTimer(stageRes.timer);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Cloud IDE.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIDE();
  }, [loadIDE]);

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#1e1e1e]">
        <LoadingPanel label="Mounting isolated team Cloud IDE..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#060b18] p-6">
        <div className="w-full max-w-lg space-y-4">
          <AlertBanner type="danger" message={error} />
          <Link
            href="/participant/workspace"
            className="inline-block rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Back to Launcher
          </Link>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#060b18] p-6">
        <EmptyState
          title="No Cloud IDE Workspace Provisioned"
          description="Select a runtime template in Team & Launcher to provision your team's isolated Cloud IDE."
          action={
            <Link
              href="/participant/workspace"
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Provision Workspace
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <>
      <RealtimeSync
        hackathonId={workspace.hackathon_id}
        onEvent={() => {
          void loadIDE();
        }}
      />
      <FocusMonitor enabled />
      <CloudIDE
        initialWorkspace={workspace}
        initialFiles={files}
        timer={timer}
        onWorkspaceChanged={setWorkspace}
      />
    </>
  );
}
