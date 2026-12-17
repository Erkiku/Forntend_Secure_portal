'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { AlertBanner, Button, Card, Input } from '@/components/ui';
import { apiFetch, setAccessToken } from '@/components/shared';
import type { UserRole } from '@/types';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const result = await apiFetch<{
        access_token?: string | null;
        user: { id: string; email: string; full_name: string; role: UserRole };
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      setAccessToken(result.access_token);
      const role = result.user.role;
      if (role === 'super_admin' || role === 'event_admin') {
        router.push('/admin/dashboard');
      } else if (role === 'judge') {
        router.push('/judge/dashboard');
      } else {
        router.push('/participant/dashboard');
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060b18] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link href="/" className="inline-flex items-center gap-2 text-sky-400">
            <ShieldCheck className="h-6 w-6" />
            <span className="text-base font-bold text-slate-100">Limited-AI Hackathon</span>
          </Link>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">Sign in to Portal</h1>
          <p className="mt-1 text-sm text-slate-400">
            Access your participant, judge, or organizer console
          </p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? <AlertBanner type="danger" message={error} /> : null}

            <Input
              label="Email address"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@college.edu"
            />

            <Input
              label="Password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />

            <Button type="submit" loading={loading} className="w-full">
              Sign in
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            New participant?{' '}
            <Link href="/register" className="font-medium text-sky-400 hover:underline">
              Create registration
            </Link>
            {' • '}
            <Link href="/admin/login" className="font-medium text-slate-300 hover:text-white hover:underline">
              Admin Login
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
