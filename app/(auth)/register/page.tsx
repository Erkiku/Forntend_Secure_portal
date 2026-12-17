'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { AlertBanner, Badge, Button, Card, Input } from '@/components/ui';
import { apiFetch } from '@/components/shared';
import type { Hackathon } from '@/types';

export default function RegisterPage() {
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    phone: '',
    college: '',
    registration_number: '',
    roll_number: '',
    academic_year: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{ hackathon: Hackathon | null }>('/api/public/hackathon')
      .then((res) => setHackathon(res.hackathon))
      .catch(() => undefined);
  }, []);

  function updateField(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setSuccessMsg(
        `Registration submitted for ${hackathon?.title ?? 'the hackathon'}! Your account is pending organizer verification before you can access the team workspace.`
      );
      setForm({
        full_name: '',
        email: '',
        password: '',
        phone: '',
        college: '',
        registration_number: '',
        roll_number: '',
        academic_year: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060b18] px-4 py-12">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center">
          <Link href="/" className="inline-flex items-center gap-2 text-sky-400">
            <ShieldCheck className="h-6 w-6" />
            <span className="text-base font-bold text-slate-100">
              {hackathon?.title ?? 'Limited-AI Hackathon'}
            </span>
          </Link>
          <div className="mt-2 flex justify-center gap-2">
            {hackathon ? (
              <Badge variant={hackathon.status === 'REGISTRATION_OPEN' ? 'success' : 'info'}>
                {hackathon.status}
              </Badge>
            ) : null}
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">
            Participant Registration
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Complete college verification details for organizer approval
          </p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? <AlertBanner type="danger" message={error} /> : null}
            {successMsg ? <AlertBanner type="success" message={successMsg} /> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Full Name"
                required
                value={form.full_name}
                onChange={(e) => updateField('full_name', e.target.value)}
                placeholder="Aarav Sharma"
              />
              <Input
                label="Phone"
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                placeholder="+91 9876543210"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Email"
                type="email"
                required
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                placeholder="aarav@college.edu"
              />
              <Input
                label="Password (min 8 chars)"
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <Input
              label="College / Institution"
              required
              value={form.college}
              onChange={(e) => updateField('college', e.target.value)}
              placeholder="Institute of Technology"
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                label="Registration No."
                required
                value={form.registration_number}
                onChange={(e) => updateField('registration_number', e.target.value)}
                placeholder="REG2026001"
              />
              <Input
                label="Roll No."
                required
                value={form.roll_number}
                onChange={(e) => updateField('roll_number', e.target.value)}
                placeholder="22CS101"
              />
              <Input
                label="Academic Year"
                required
                value={form.academic_year}
                onChange={(e) => updateField('academic_year', e.target.value)}
                placeholder="3rd Year"
              />
            </div>

            <Button type="submit" loading={loading} className="w-full">
              Submit Registration
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            Already registered?{' '}
            <Link href="/login" className="font-medium text-sky-400 hover:underline">
              Sign in
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
