'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { AppShell, apiFetch } from '@/components/shared';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  LoadingPanel,
  Textarea,
} from '@/components/ui';
import type { JudgeScore, Submission } from '@/types';

interface JudgeAssignmentItem {
  id: string;
  assigned_at: string;
  submission: Submission & {
    team?: { id: string; team_name: string; team_code: string } | null;
    stage?: { id: string; stage_number: number; title: string } | null;
    budget?: { prompts_used: number; prompt_limit: number } | null;
    scores?: JudgeScore[];
  };
}

export default function JudgeDashboardPage() {
  const [assignments, setAssignments] = useState<JudgeAssignmentItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scores, setScores] = useState({
    innovation_score: 80,
    code_quality_score: 80,
    problem_solving_score: 80,
    engineering_score: 80,
    prompt_efficiency_score: 80,
    feedback: '',
    technical_observations: '',
    recommendation: 'accept' as 'strong_accept' | 'accept' | 'borderline' | 'reject',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAssigned = useCallback(async () => {
    try {
      const res = await apiFetch<{ assignments: JudgeAssignmentItem[] }>(
        '/api/judge/submissions'
      );
      setAssignments(res.assignments);
      if (res.assignments.length > 0 && !selectedId) {
        setSelectedId(res.assignments[0].submission.id);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned submissions.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    void loadAssigned();
  }, [loadAssigned]);

  const activeItem = assignments.find((a) => a.submission.id === selectedId) ?? null;

  async function handleSubmitScore(e: React.FormEvent) {
    e.preventDefault();
    if (!activeItem) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      await apiFetch('/api/judge/scores', {
        method: 'POST',
        body: JSON.stringify({
          submission_id: activeItem.submission.id,
          ...scores,
        }),
      });
      setNotice(`Evaluation saved for ${activeItem.submission.project_name}.`);
      await loadAssigned();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit evaluation.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Judge Evaluation Portal"
      roleLabel="Judge"
      navItems={[{ href: '/judge/dashboard', label: 'Assigned Submissions' }]}
    >
      {loading ? (
        <LoadingPanel label="Loading assigned submissions..." />
      ) : (
        <div className="space-y-5">
          {error ? <AlertBanner type="danger" message={error} /> : null}
          {notice ? <AlertBanner type="success" message={notice} /> : null}

          {assignments.length === 0 ? (
            <EmptyState
              title="No Assigned Submissions"
              description="Organizers have not assigned any team submissions to your judge account yet."
            />
          ) : (
            <div className="grid gap-5 lg:grid-cols-5">
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Assigned Teams"
                  subtitle={`${assignments.length} submission(s)`}
                />
                <div className="space-y-2.5">
                  {assignments.map((item) => {
                    const sub = item.submission;
                    const active = sub.id === selectedId;
                    const evaluated = (sub.scores?.length ?? 0) > 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(sub.id)}
                        className={`w-full rounded-lg border p-3 text-left transition ${
                          active
                            ? 'border-sky-500/60 bg-sky-500/10'
                            : 'border-slate-800 bg-[#060b18] hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-white">{sub.project_name}</p>
                          <Badge variant={evaluated ? 'success' : 'warning'}>
                            {evaluated ? 'Scored' : 'Pending'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          {sub.team?.team_name ?? 'Team'} • Stage {sub.stage?.stage_number ?? '?'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </Card>

              <Card className="lg:col-span-3">
                {activeItem ? (
                  <>
                    <CardHeader
                      title={activeItem.submission.project_name}
                      subtitle={`Team: ${activeItem.submission.team?.team_name ?? 'Unknown'} • AI Prompts Used: ${
                        activeItem.submission.budget?.prompts_used ?? 0
                      }/${activeItem.submission.budget?.prompt_limit ?? 20}`}
                    />

                    <p className="text-sm text-slate-300">
                      {activeItem.submission.project_description}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-3 text-xs">
                      {activeItem.submission.github_url ? (
                        <a
                          href={activeItem.submission.github_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                        >
                          GitHub Repo <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                      {activeItem.submission.deployment_url ? (
                        <a
                          href={activeItem.submission.deployment_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                        >
                          Live Demo <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>

                    <form onSubmit={handleSubmitScore} className="mt-6 space-y-4 border-t border-slate-800 pt-5">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Input
                          label="Innovation (20%)"
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={scores.innovation_score}
                          onChange={(e) =>
                            setScores((p) => ({ ...p, innovation_score: Number(e.target.value) }))
                          }
                        />
                        <Input
                          label="Code Quality (20%)"
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={scores.code_quality_score}
                          onChange={(e) =>
                            setScores((p) => ({
                              ...p,
                              code_quality_score: Number(e.target.value),
                            }))
                          }
                        />
                        <Input
                          label="Problem Solving (20%)"
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={scores.problem_solving_score}
                          onChange={(e) =>
                            setScores((p) => ({
                              ...p,
                              problem_solving_score: Number(e.target.value),
                            }))
                          }
                        />
                        <Input
                          label="Engineering (25%)"
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={scores.engineering_score}
                          onChange={(e) =>
                            setScores((p) => ({
                              ...p,
                              engineering_score: Number(e.target.value),
                            }))
                          }
                        />
                        <Input
                          label="Prompt Efficiency (15%)"
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={scores.prompt_efficiency_score}
                          onChange={(e) =>
                            setScores((p) => ({
                              ...p,
                              prompt_efficiency_score: Number(e.target.value),
                            }))
                          }
                        />
                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-slate-300">
                            Recommendation
                          </label>
                          <select
                            value={scores.recommendation}
                            onChange={(e) =>
                              setScores((p) => ({
                                ...p,
                                recommendation: e.target.value as typeof scores.recommendation,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-700/80 bg-[#060b18] px-3 py-2 text-sm text-slate-100"
                          >
                            <option value="strong_accept">Strong Accept</option>
                            <option value="accept">Accept</option>
                            <option value="borderline">Borderline</option>
                            <option value="reject">Reject</option>
                          </select>
                        </div>
                      </div>

                      <Textarea
                        label="Written Feedback"
                        rows={3}
                        required
                        value={scores.feedback}
                        onChange={(e) => setScores((p) => ({ ...p, feedback: e.target.value }))}
                        placeholder="Summarize strengths, architecture quality, and areas to improve..."
                      />

                      <Textarea
                        label="Technical Observations"
                        rows={2}
                        value={scores.technical_observations}
                        onChange={(e) =>
                          setScores((p) => ({ ...p, technical_observations: e.target.value }))
                        }
                        placeholder="Notes on prompt efficiency and debugging under Stage 3 constraints..."
                      />

                      <Button type="submit" loading={saving}>
                        Submit Evaluation
                      </Button>
                    </form>
                  </>
                ) : null}
              </Card>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
