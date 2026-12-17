'use client';

import React from 'react';
import { AppShell, type NavItem } from '@/components/shared';

const ADMIN_NAV: NavItem[] = [
  { href: '/admin/dashboard', label: 'Command Center' },
  { href: '/admin/participants', label: 'Participants & Activity' },
  { href: '/admin/teams', label: 'Teams & Quotas' },
  { href: '/admin/workspaces', label: 'Workspaces Monitor' },
  { href: '/admin/stages', label: 'Stages & Timer' },
  { href: '/admin/ai-control', label: 'AI Control & Lockdown' },
  { href: '/admin/challenges', label: 'Challenges' },
  { href: '/admin/submissions', label: 'Submissions & Judges' },
  { href: '/admin/security', label: 'Security & Audit Monitor' },
];

export function AdminShell({
  title,
  headerRight,
  children,
}: {
  title: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AppShell
      title={title}
      roleLabel="Organizer Admin"
      navItems={ADMIN_NAV}
      headerRight={headerRight}
    >
      {children}
    </AppShell>
  );
}
