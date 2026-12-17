'use client';

import React from 'react';
import {
  Braces,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  Hash,
  Terminal,
} from 'lucide-react';

function TextBadge({
  label,
  className,
}: {
  label: string;
  className: string;
}) {
  return (
    <span
      className={`inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-[2px] px-0.5 text-[9px] font-extrabold tracking-tight ${className}`}
    >
      {label}
    </span>
  );
}

export function FileTypeBadge({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return <TextBadge label="JS" className="text-amber-300" />;
  }
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return <TextBadge label="TS" className="text-sky-400" />;
  }
  if (lower.endsWith('.py')) {
    return <TextBadge label="PY" className="text-blue-400" />;
  }
  if (lower.endsWith('.c')) {
    return <TextBadge label="C" className="text-blue-300" />;
  }
  if (
    lower.endsWith('.cpp') ||
    lower.endsWith('.cc') ||
    lower.endsWith('.cxx') ||
    lower.endsWith('.hpp') ||
    lower.endsWith('.h')
  ) {
    return <TextBadge label="C++" className="text-indigo-300" />;
  }
  if (lower.endsWith('.java')) {
    return <TextBadge label="JV" className="text-orange-300" />;
  }
  if (lower.endsWith('.go')) {
    return <TextBadge label="GO" className="text-cyan-300" />;
  }
  if (lower.endsWith('.rs')) {
    return <TextBadge label="RS" className="text-amber-400" />;
  }
  if (lower.endsWith('.php')) {
    return <TextBadge label="PHP" className="text-violet-300" />;
  }
  if (lower.endsWith('.rb')) {
    return <TextBadge label="RB" className="text-rose-400" />;
  }
  if (lower.endsWith('.cs')) {
    return <TextBadge label="C#" className="text-emerald-300" />;
  }
  if (lower.endsWith('.sql')) {
    return <Database className="h-3.5 w-3.5 shrink-0 text-amber-300" />;
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    return <Code2 className="h-3.5 w-3.5 shrink-0 text-orange-400" />;
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss')) {
    return <Hash className="h-3.5 w-3.5 shrink-0 text-sky-300" />;
  }
  if (lower.endsWith('.json')) {
    return <Braces className="h-3.5 w-3.5 shrink-0 text-yellow-300" />;
  }
  if (lower.endsWith('.sh') || lower.endsWith('.bash') || lower.endsWith('.zsh')) {
    return <Terminal className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
  }
  if (lower.endsWith('.md')) {
    return <FileText className="h-3.5 w-3.5 shrink-0 text-sky-300" />;
  }
  return <FileCode className="h-3.5 w-3.5 shrink-0 text-slate-400" />;
}

export function FolderToggleIcon({ open }: { open: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-slate-400">
      {open ? (
        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
      )}
      {open ? (
        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-300/90" />
      ) : (
        <Folder className="h-3.5 w-3.5 shrink-0 text-amber-300/80" />
      )}
    </span>
  );
}

export interface OutlineSymbol {
  name: string;
  kind: 'function' | 'class' | 'tag' | 'rule';
  line: number;
}

export function extractOutlineSymbols(
  content: string,
  language: string
): OutlineSymbol[] {
  if (!content) return [];
  const lines = content.split(/\r?\n/);
  const symbols: OutlineSymbol[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (language === 'javascript' || language === 'typescript') {
      const fn = line.match(/(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)/);
      if (fn) {
        symbols.push({ name: fn[1], kind: 'function', line: i + 1 });
        continue;
      }
      const cls = line.match(/(?:export\s+)?class\s+([A-Za-z0-9_$]+)/);
      if (cls) {
        symbols.push({ name: cls[1], kind: 'class', line: i + 1 });
      }
    } else if (language === 'python') {
      const def = line.match(/^\s*(?:async\s+)?def\s+([A-Za-z0-9_]+)/);
      if (def) {
        symbols.push({ name: def[1], kind: 'function', line: i + 1 });
        continue;
      }
      const cls = line.match(/^\s*class\s+([A-Za-z0-9_]+)/);
      if (cls) {
        symbols.push({ name: cls[1], kind: 'class', line: i + 1 });
      }
    } else if (language === 'c' || language === 'cpp') {
      const structMatch = line.match(/^\s*(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (structMatch) {
        symbols.push({ name: structMatch[1], kind: 'class', line: i + 1 });
        continue;
      }
      const fn = line.match(
        /^\s*(?:inline\s+|static\s+|virtual\s+)?(?:void|int|long|double|float|char|bool|auto|std::[A-Za-z0-9_:<>]+)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{?/
      );
      if (fn && !['if', 'for', 'while', 'switch'].includes(fn[1])) {
        symbols.push({ name: fn[1], kind: 'function', line: i + 1 });
      }
    } else if (language === 'java' || language === 'csharp') {
      const cls = line.match(/\b(?:class|interface|record)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (cls) {
        symbols.push({ name: cls[1], kind: 'class', line: i + 1 });
        continue;
      }
      const method = line.match(
        /^\s*(?:public|private|protected|static|\s)+[\w<>\[\]]+\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{?/
      );
      if (method && !['if', 'for', 'while', 'switch'].includes(method[1])) {
        symbols.push({ name: method[1], kind: 'function', line: i + 1 });
      }
    } else if (language === 'go') {
      const st = line.match(/^\s*type\s+([A-Za-z_][A-Za-z0-9_]*)\s+struct\b/);
      if (st) {
        symbols.push({ name: st[1], kind: 'class', line: i + 1 });
        continue;
      }
      const fn = line.match(/^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
      if (fn) {
        symbols.push({ name: fn[1], kind: 'function', line: i + 1 });
      }
    } else if (language === 'rust') {
      const st = line.match(/^\s*(?:pub\s+)?(?:struct|enum|trait)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (st) {
        symbols.push({ name: st[1], kind: 'class', line: i + 1 });
        continue;
      }
      const fn = line.match(/^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
      if (fn) {
        symbols.push({ name: fn[1], kind: 'function', line: i + 1 });
      }
    } else if (language === 'php' || language === 'ruby') {
      const cls = line.match(/^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (cls) {
        symbols.push({ name: cls[1], kind: 'class', line: i + 1 });
        continue;
      }
      const fn = line.match(/^\s*(?:function|def)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (fn) {
        symbols.push({ name: fn[1], kind: 'function', line: i + 1 });
      }
    } else if (language === 'html') {
      const tag = line.match(/^\s*<(h[1-3]|main|header|section|button|form|script)\b/i);
      if (tag) {
        symbols.push({ name: `<${tag[1]}>`, kind: 'tag', line: i + 1 });
      }
    } else if (language === 'css') {
      const rule = line.match(/^([.#]?[A-Za-z0-9_-]+)\s*\{/);
      if (rule) {
        symbols.push({ name: rule[1], kind: 'rule', line: i + 1 });
      }
    }
    if (symbols.length >= 40) break;
  }

  return symbols;
}
