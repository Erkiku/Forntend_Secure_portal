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
  Input,
  LoadingPanel,
  Textarea,
} from '@/components/ui';
import type { Challenge, Hackathon, Stage } from '@/types';

export default function AdminChallengesPage() {
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [form, setForm] = useState({
    stage_id: '',
    title: '',
    description: '',
    instructions: '',
    documentation_url: '',
    is_published: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [overview, stageRes, challengeRes] = await Promise.all([
        apiFetch<{ hackathon: Hackathon | null }>('/api/admin/overview'),
        apiFetch<{ stages: Stage[] }>('/api/admin/stages'),
        apiFetch<{ challenges: Challenge[] }>('/api/admin/challenges'),
      ]);
      setHackathon(overview.hackathon);
      setStages(stageRes.stages);
      setChallenges(challengeRes.challenges);
      if (stageRes.stages.length > 0 && !form.stage_id) {
        setForm((p) => ({ ...p, stage_id: stageRes.stages[0].id }));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load challenges.');
    } finally {
      setLoading(false);
    }
  }, [form.stage_id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon || !form.stage_id) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/admin/challenges', {
        method: 'POST',
        body: JSON.stringify({
          hackathon_id: hackathon.id,
          stage_id: form.stage_id,
          title: form.title,
          description: form.description,
          instructions: form.instructions,
          documentation_url: form.documentation_url || null,
          is_published: form.is_published,
        }),
      });
      setForm((p) => ({
        ...p,
        title: '',
        description: '',
        instructions: '',
        documentation_url: '',
      }));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create challenge.');
    } finally {
      setSaving(false);
    }
  }

  async function publishChallenge(id: string) {
    setSaving(true);
    try {
      await apiFetch(`/api/admin/challenges/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_published: true }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell title="Challenge Management">
      {loading ? (
        <LoadingPanel label="Loading challenges..." />
      ) : (
        <div className="space-y-6">
          {error ? <AlertBanner type="danger" message={error} /> : null}

          <Card>
            <CardHeader
              title="Create Stage Challenge"
              subtitle="Publish surprise constraints or broken Stage 3 debugging modules"
            />
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Target Stage</label>
                  <select
                    value={form.stage_id}
                    onChange={(e) => setForm((p) => ({ ...p, stage_id: e.target.value }))}
                    className="w-full rounded-lg border border-slate-700/80 bg-[#060b18] px-3 py-2 text-sm text-slate-100"
                  >
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        Stage {s.stage_number}: {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                <Input
                  label="Challenge Title"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Deprecated Payment SDK Migration"
                />
              </div>

              <Textarea
                label="Description"
                required
                rows={2}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Brief overview of the engineering constraint..."
              />

              <Textarea
                label="Detailed Instructions"
                required
                rows={4}
                value={form.instructions}
                onChange={(e) => setForm((p) => ({ ...p, instructions: e.target.value }))}
                placeholder="Step-by-step deliverables, test criteria, and constraints..."
              />

              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex-1 min-w-[240px]">
                  <Input
                    label="Documentation URL (optional)"
                    type="url"
                    value={form.documentation_url}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, documentation_url: e.target.value }))
                    }
                    placeholder="https://docs.example.com/v2-migration"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.is_published}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, is_published: e.target.checked }))
                    }
                  />
                  Publish immediately
                </label>
                <Button type="submit" loading={saving} disabled={!hackathon || stages.length === 0}>
                  Save Challenge
                </Button>
              </div>
            </form>
          </Card>

          <Card>
            <CardHeader title="Challenge Repository" subtitle="Published and draft challenges" />
            {challenges.length === 0 ? (
              <EmptyState title="No Challenges" description="Create your first stage challenge above." />
            ) : (
              <div className="space-y-3">
                {challenges.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#060b18] p-3.5 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-white">{ch.title}</p>
                        <Badge variant={ch.is_published ? 'success' : 'warning'}>
                          {ch.is_published ? 'Published' : 'Draft'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-slate-400">{ch.description}</p>
                    </div>
                    {!ch.is_published ? (
                      <Button
                        variant="primary"
                        className="px-3 py-1.5 text-xs"
                        loading={saving}
                        onClick={() => publishChallenge(ch.id)}
                      >
                        Publish Now
                      </Button>
                    ) : null}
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
