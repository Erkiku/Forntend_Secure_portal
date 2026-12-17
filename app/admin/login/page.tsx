'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LockKeyhole, ShieldAlert } from 'lucide-react';
import { AlertBanner, Badge, Button, Card, Input } from '@/components/ui';
import { apiFetch, clearAccessToken, setAccessToken } from '@/components/shared';
import type { UserRole } from '@/types';

export default function AdminLoginPage() {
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

      if (result.user.role !== 'super_admin' && result.user.role !== 'event_admin') {
        await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
        clearAccessToken();
        setError(
          `Access denied: Account role "${result.user.role}" is not authorized for Organizer Admin Console.`
        );
        return;
      }

      setAccessToken(result.access_token);
      router.push('/admin/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060b18] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
            <LockKeyhole className="h-3.5 w-3.5" />
            Organizer Command Console
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Admin Portal Sign In
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Restricted to Super Admin and Event Admin accounts
          </p>
        </div>

        <Card className="border-slate-800">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? <AlertBanner type="danger" message={error} /> : null}

            <Input
              label="Admin Email / Username"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@yourdomain.com"
            />

            <Input
              label="Password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
            />

            <Button type="submit" loading={loading} className="w-full">
              Authenticate to Admin Console
            </Button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              All admin logins are audited
            </span>
            <Badge variant="info">RBAC Protected</Badge>
          </div>
        </Card>

        <p className="text-center text-xs text-slate-500">
          Participant or Judge?{' '}
          <Link href="/login" className="text-sky-400 hover:underline">
            Go to Portal Login
          </Link>
        </p>
      </div>
    </div>
  );
}
