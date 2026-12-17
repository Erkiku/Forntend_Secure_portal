'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { AdminShell } from '@/components/admin';
import { apiFetch, downloadApiFile } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  LoadingPanel,
} from '@/components/ui';
import type { JudgeScore, Submission } from '@/types';

interface SubmissionRow extends Submission {
  team?: { team_name: string; team_code: string } | null;
  stage?: { stage_number: number; title: string } | null;
  scores?: JudgeScore[];
}

interface JudgeOption {
  id: string;
  full_name: string;
  email: string;
}

export default function AdminSubmissionsPage() {
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [judges, setJudges] = useState<JudgeOption[]>([]);
  const [selectedJudges, setSelectedJudges] = useState<Record<string, string>>({});
  const [stageFilter, setStageFilter] = useState<'all' | '1' | '2' | '3'>('all');
  const [loading, setLoading] = useState(true);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [subRes, judgeRes] = await Promise.all([
        apiFetch<{ submissions: SubmissionRow[] }>('/api/admin/submissions'),
        apiFetch<{ judges: JudgeOption[] }>('/api/admin/judges'),
      ]);
      setSubmissions(subRes.submissions);
      setJudges(judgeRes.judges);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load submissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function assignJudge(submissionId: string) {
    const judgeId = selectedJudges[submissionId] ?? judges[0]?.id;
    if (!judgeId) return;
    setAssigningId(submissionId);
    setError(null);
    try {
      await apiFetch('/api/admin/judges/assign', {
        method: 'POST',
        body: JSON.stringify({ judge_id: judgeId, submission_id: submissionId }),
      });
      setNotice('Judge assigned to submission.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign judge.');
    } finally {
      setAssigningId(null);
    }
  }

  const filtered = submissions.filter((s) =>
    stageFilter === 'all' ? true : String(s.stage?.stage_number ?? '') === stageFilter
  );

  return (
    <AdminShell
      title="Submissions & Judging Management"
      headerRight={
        <Button
          variant="secondary"
          className="px-3 py-2 text-xs"
          onClick={() => {
            void downloadApiFile(
              '/api/admin/submissions/export',
              'hackathon-submissions.csv'
            ).catch((err) =>
              setError(err instanceof Error ? err.message : 'Export failed.')
            );
          }}
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </Button>
      }
    >
      {loading ? (
        <LoadingPanel label="Loading submissions and judges..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}
          {notice ? <AlertBanner type="success" message={notice} /> : null}

          <Card>
            <CardHeader
              title={`Team Submissions (${filtered.length})`}
              subtitle="Filter by stage, assign judges, and review evaluation scores"
              action={
                <div className="flex gap-1.5">
                  {(['all', '1', '2', '3'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStageFilter(st)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        stageFilter === st
                          ? 'bg-sky-500 text-slate-950'
                          : 'border border-slate-800 bg-[#060b18] text-slate-300'
                      }`}
                    >
                      {st === 'all' ? 'All Stages' : `Stage ${st}`}
                    </button>
                  ))}
                </div>
              }
            />

            {filtered.length === 0 ? (
              <EmptyState
                title="No Submissions"
                description="Team project submissions will appear here."
              />
            ) : (
              <div className="space-y-3">
                {filtered.map((sub) => {
                  const scoreList = sub.scores ?? [];
                  const avg =
                    scoreList.length > 0
                      ? (
                          scoreList.reduce((acc, s) => acc + Number(s.total_score), 0) /
                          scoreList.length
                        ).toFixed(1)
                      : null;

                  return (
                    <div
                      key={sub.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#060b18] p-4 text-xs"
                    >
                      <div className="max-w-xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-white">{sub.project_name}</p>
                          <Badge variant="info">Stage {sub.stage?.stage_number ?? '?'}</Badge>
                          <Badge variant="success">{sub.submission_status}</Badge>
                          {avg ? <Badge variant="warning">Avg Score: {avg}/100</Badge> : null}
                        </div>
                        <p className="mt-1 text-slate-400">
                          {sub.team?.team_name ?? 'Team'} •{' '}
                          {new Date(sub.submitted_at).toLocaleString()}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-3">
                          {sub.github_url ? (
                            <a
                              href={sub.github_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                            >
                              GitHub <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                          {sub.deployment_url ? (
                            <a
                              href={sub.deployment_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                            >
                              Live Demo <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </div>
                      </div>

                      {judges.length > 0 ? (
                        <div className="flex items-center gap-2">
                          <select
                            aria-label="Select Judge"
                            value={selectedJudges[sub.id] ?? judges[0]?.id ?? ''}
                            onChange={(e) =>
                              setSelectedJudges((p) => ({ ...p, [sub.id]: e.target.value }))
                            }
                            className="rounded-lg border border-slate-700 bg-[#0b132b] px-2.5 py-1.5 text-xs text-slate-100"
                          >
                            {judges.map((j) => (
                              <option key={j.id} value={j.id}>
                                {j.full_name} ({j.email})
                              </option>
                            ))}
                          </select>
                          <Button
                            variant="secondary"
                            className="px-3 py-1.5 text-xs"
                            loading={assigningId === sub.id}
                            onClick={() => void assignJudge(sub.id)}
                          >
                            Assign Judge
                          </Button>
                        </div>
                      ) : (
                        <span className="text-slate-500">No judge accounts yet</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}
    </AdminShell>
  );
}
