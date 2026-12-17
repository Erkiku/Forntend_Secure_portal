'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin';
import { ServerCountdown, apiFetch } from '@/components/shared';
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
import type { Hackathon, Stage, TimerSnapshot } from '@/types';

interface StageWithTimer extends Stage {
  timer: TimerSnapshot;
}

export default function AdminStagesPage() {
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [stages, setStages] = useState<StageWithTimer[]>([]);
  const [stageNum, setStageNum] = useState<1 | 2 | 3>(1);
  const [title, setTitle] = useState('Build in Public');
  const [durationMinutes, setDurationMinutes] = useState(360);
  const [confirmStage3, setConfirmStage3] = useState<StageWithTimer | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStages = useCallback(async () => {
    try {
      const [overview, stagesRes] = await Promise.all([
        apiFetch<{ hackathon: Hackathon | null }>('/api/admin/overview'),
        apiFetch<{ stages: StageWithTimer[] }>('/api/admin/stages'),
      ]);
      setHackathon(overview.hackathon);
      setStages(stagesRes.stages);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load stages.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStages();
  }, [loadStages]);

  async function handleCreateStage(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon) return;
    setBusyId('create');
    setError(null);
    try {
      await apiFetch('/api/admin/stages', {
        method: 'POST',
        body: JSON.stringify({
          hackathon_id: hackathon.id,
          stage_number: stageNum,
          title,
          duration_minutes: durationMinutes,
        }),
      });
      await loadStages();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create stage.');
    } finally {
      setBusyId(null);
    }
  }

  async function transitionStage(
    stageId: string,
    action: 'activate' | 'pause' | 'resume' | 'complete'
  ) {
    setBusyId(stageId);
    setError(null);
    try {
      await apiFetch(`/api/admin/stages/${stageId}/${action}`, {
        method: 'POST',
        body: action === 'activate' ? JSON.stringify({}) : undefined,
      });
      setConfirmStage3(null);
      await loadStages();
    } catch (err) {
      setConfirmStage3(null);
      setError(err instanceof Error ? err.message : `Failed to ${action} stage.`);
    } finally {
      setBusyId(null);
    }
  }

  async function markHackathonReady() {
    if (!hackathon) return;
    setBusyId('ready');
    try {
      await apiFetch(`/api/admin/hackathons/${hackathon.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'READY' }),
      });
      await loadStages();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark hackathon READY.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminShell title="Stage & Timer Management">
      {loading ? (
        <LoadingPanel label="Loading stages..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}

          {hackathon && hackathon.status === 'DRAFT' ? (
            <Card>
              <CardHeader
                title={`Event Status: ${hackathon.status}`}
                subtitle="Mark the hackathon as READY before activating Stage 1."
                action={
                  <Button loading={busyId === 'ready'} onClick={markHackathonReady}>
                    Mark Event READY
                  </Button>
                }
              />
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title="Create Hackathon Stage"
              subtitle="Configure Stage 1 (Build in Public), Stage 2 (Constraints), or Stage 3 (Reverse Hackathon)"
            />
            <form onSubmit={handleCreateStage} className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Stage Number</label>
                <select
                  value={stageNum}
                  onChange={(e) => setStageNum(Number(e.target.value) as 1 | 2 | 3)}
                  className="w-full rounded-lg border border-slate-700/80 bg-[#060b18] px-3 py-2 text-sm text-slate-100"
                >
                  <option value={1}>Stage 1 (Day 1)</option>
                  <option value={2}>Stage 2 (Day 2)</option>
                  <option value={3}>Stage 3 (Day 3 - AI Lockdown)</option>
                </select>
              </div>
              <Input
                label="Stage Title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Input
                label="Duration (minutes)"
                type="number"
                min={1}
                max={4320}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
              <div className="flex items-end">
                <Button type="submit" loading={busyId === 'create'} disabled={!hackathon} className="w-full">
                  Create Stage
                </Button>
              </div>
            </form>
          </Card>

          {stages.length === 0 ? (
            <EmptyState
              title="No Stages Configured"
              description="Create Stages 1, 2, and 3 above to control the three-day schedule."
            />
          ) : (
            <div className="space-y-4">
              {stages.map((stage) => (
                <Card key={stage.id}>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="info">Stage {stage.stage_number}</Badge>
                        <h3 className="text-base font-semibold text-white">{stage.title}</h3>
                        <Badge
                          variant={
                            stage.status === 'active'
                              ? 'success'
                              : stage.status === 'paused'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {stage.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Configured Duration: {stage.duration_minutes} mins
                      </p>
                    </div>

                    <ServerCountdown timer={stage.timer} />
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-4">
                    {stage.status === 'upcoming' ? (
                      <Button
                        variant={stage.stage_number === 3 ? 'danger' : 'primary'}
                        loading={busyId === stage.id}
                        onClick={() => {
                          if (stage.stage_number === 3) {
                            setConfirmStage3(stage);
                          } else {
                            void transitionStage(stage.id, 'activate');
                          }
                        }}
                      >
                        {stage.stage_number === 3
                          ? 'Activate Stage 3 (Triggers Global AI Lockdown)'
                          : `Activate Stage ${stage.stage_number}`}
                      </Button>
                    ) : null}

                    {stage.status === 'active' && stage.stage_number !== 3 ? (
                      <Button
                        variant="secondary"
                        loading={busyId === stage.id}
                        onClick={() => transitionStage(stage.id, 'pause')}
                      >
                        Pause Stage
                      </Button>
                    ) : null}

                    {stage.status === 'paused' ? (
                      <Button
                        variant="primary"
                        loading={busyId === stage.id}
                        onClick={() => transitionStage(stage.id, 'resume')}
                      >
                        Resume Stage
                      </Button>
                    ) : null}

                    {stage.status === 'active' || stage.status === 'paused' ? (
                      <Button
                        variant="secondary"
                        loading={busyId === stage.id}
                        onClick={() => transitionStage(stage.id, 'complete')}
                      >
                        Complete Stage
                      </Button>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          )}

          <ConfirmDialog
            open={Boolean(confirmStage3)}
            title="Activate Stage 3 & Global AI Lockdown?"
            description="Activating Stage 3 permanently disables all portal AI endpoints across every team for the rest of the event. Ordinary admins cannot reverse this lockdown."
            confirmLabel="Activate Stage 3 & Lock AI"
            variant="danger"
            loading={Boolean(busyId)}
            onConfirm={() => {
              if (confirmStage3) {
                void transitionStage(confirmStage3.id, 'activate');
              }
            }}
            onCancel={() => setConfirmStage3(null)}
          />
        </div>
      )}
    </AdminShell>
  );
}
