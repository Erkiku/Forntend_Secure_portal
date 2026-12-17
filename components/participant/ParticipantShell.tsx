'use client';

import React from 'react';
import { AppShell, FocusMonitor, type NavItem } from '@/components/shared';

const PARTICIPANT_NAV: NavItem[] = [
  { href: '/participant/dashboard', label: 'Dashboard' },
  { href: '/participant/workspace', label: 'Team & Launcher' },
  { href: '/participant/ide', label: 'Cloud IDE' },
  { href: '/participant/challenges', label: 'Challenges' },
  { href: '/participant/submissions', label: 'Submissions' },
];

export function ParticipantShell({
  title,
  headerRight,
  monitorFocus = true,
  children,
}: {
  title: string;
  headerRight?: React.ReactNode;
  monitorFocus?: boolean;
  children: React.ReactNode;
}) {
  return (
    <AppShell
      title={title}
      roleLabel="Participant"
      navItems={PARTICIPANT_NAV}
      headerRight={headerRight}
    >
      <FocusMonitor enabled={monitorFocus} />
      {children}
    </AppShell>
  );
}
