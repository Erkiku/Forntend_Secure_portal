'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ParticipantShell } from '@/components/participant';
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
  Textarea,
} from '@/components/ui';
import type { Stage, Submission, TimerSnapshot } from '@/types';

interface SubmissionWithStage extends Submission {
  stage?: { id: string; stage_number: number; title: string } | null;
}

export default function ParticipantSubmissionsPage() {
  const [activeStage, setActiveStage] = useState<Stage | null>(null);
  const [timer, setTimer] = useState<TimerSnapshot | null>(null);
  const [history, setHistory] = useState<SubmissionWithStage[]>([]);
  const [form, setForm] = useState({
    project_name: '',
    project_description: '',
    github_url: '',
    deployment_url: '',
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [stageRes, histRes] = await Promise.all([
        apiFetch<{ stage: Stage | null; timer: TimerSnapshot }>('/api/participant/stage'),
        apiFetch<{ submissions: SubmissionWithStage[] }>('/api/submissions/history'),
      ]);
      setActiveStage(stageRes.stage);
      setTimer(stageRes.timer);
      setHistory(histRes.submissions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load submissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function submitProject() {
    if (!activeStage) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await apiFetch('/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          stage_id: activeStage.id,
          project_name: form.project_name,
          project_description: form.project_description,
          github_url: form.github_url || null,
          deployment_url: form.deployment_url || null,
        }),
      });
      setConfirmOpen(false);
      setSuccess('Project submitted and recorded with authoritative server timestamp.');
      setForm({
        project_name: '',
        project_description: '',
        github_url: '',
        deployment_url: '',
      });
      await loadData();
    } catch (err) {
      setConfirmOpen(false);
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = Boolean(activeStage && activeStage.status === 'active' && !timer?.is_expired);

  return (
    <ParticipantShell
      title="Submission Center"
      headerRight={<ServerCountdown timer={timer} />}
    >
      {loading ? (
        <LoadingPanel label="Loading submission center..." />
      ) : (
        <div className="space-y-5">
          {error ? <AlertBanner type="danger" message={error} /> : null}
          {success ? <AlertBanner type="success" message={success} /> : null}

          {!canSubmit ? (
            <AlertBanner
              type="warning"
              title="Submissions Currently Closed"
              message="Submissions are accepted only while a hackathon stage is active and before the server deadline."
            />
          ) : null}

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Submit Stage Project"
                subtitle={
                  activeStage
                    ? `Target: Stage ${activeStage.stage_number} — ${activeStage.title}`
                    : 'No active stage'
                }
              />

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setConfirmOpen(true);
                }}
                className="space-y-4"
              >
                <Input
                  label="Project Name"
                  required
                  disabled={!canSubmit}
                  value={form.project_name}
                  onChange={(e) => setForm((p) => ({ ...p, project_name: e.target.value }))}
                  placeholder="Autonomous Patch Verifier"
                />

                <Textarea
                  label="Project Description"
                  required
                  rows={4}
                  disabled={!canSubmit}
                  value={form.project_description}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, project_description: e.target.value }))
                  }
                  placeholder="Describe architecture, constraints solved, and engineering trade-offs..."
                />

                <Input
                  label="GitHub Repository URL"
                  type="url"
                  disabled={!canSubmit}
                  value={form.github_url}
                  onChange={(e) => setForm((p) => ({ ...p, github_url: e.target.value }))}
                  placeholder="https://github.com/team/project"
                />

                <Input
                  label="Deployment URL (optional)"
                  type="url"
                  disabled={!canSubmit}
                  value={form.deployment_url}
                  onChange={(e) => setForm((p) => ({ ...p, deployment_url: e.target.value }))}
                  placeholder="https://project.vercel.app"
                />

                <Button type="submit" disabled={!canSubmit} className="w-full">
                  Review &amp; Submit Project
                </Button>
              </form>
            </Card>

            <Card>
              <CardHeader title="Submission History" subtitle="Your team's recorded submissions" />
              {history.length === 0 ? (
                <EmptyState
                  title="No Submissions Yet"
                  description="Once submitted, your timestamped stage submissions will appear here."
                />
              ) : (
                <div className="space-y-3">
                  {history.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-lg border border-slate-800 bg-[#060b18] p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">{sub.project_name}</p>
                        <Badge variant="success">{sub.submission_status}</Badge>
                      </div>
                      <p className="mt-1 text-slate-400">
                        Stage {sub.stage?.stage_number ?? '?'} •{' '}
                        {new Date(sub.submitted_at).toLocaleString()}
                      </p>
                      <p className="mt-2 text-slate-300">{sub.project_description}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <ConfirmDialog
            open={confirmOpen}
            title="Confirm Stage Submission"
            description="Submit this project for the active stage? Deadlines and uniqueness policies are enforced by the backend."
            confirmLabel="Confirm Submit"
            variant="primary"
            loading={submitting}
            onConfirm={submitProject}
            onCancel={() => setConfirmOpen(false)}
          />
        </div>
      )}
    </ParticipantShell>
  );
}
