'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eraser,
  Plus,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';

export type BottomTab = 'problems' | 'output' | 'debug' | 'terminal';

export interface ProblemMarker {
  file: string;
  message: string;
  severity: 'error' | 'warning';
  startLineNumber: number;
  startColumn: number;
}

export type TerminalProfile =
  | 'bash'
  | 'node'
  | 'python'
  | 'c/c++'
  | 'java'
  | 'go'
  | 'rust';

export interface TerminalRuntimeInfo {
  id: string;
  label: string;
  command: string;
  available: boolean;
  version: string | null;
  extensions: string[];
}

export interface TerminalEntry {
  id: string;
  command: string;
  cwd?: string;
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
}

export interface TerminalSession {
  id: string;
  name: string;
  profile: TerminalProfile;
  cwd: string;
  entries: TerminalEntry[];
}

export interface OutputRunEntry {
  id: string;
  label: string;
  command?: string;
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
}

const ANSI_COLOR_CLASS: Record<number, string> = {
  30: 'text-[#6a6a6a]',
  31: 'text-[#f48771]',
  32: 'text-[#4ec9b0]',
  33: 'text-[#dcdcaa]',
  34: 'text-[#569cd6]',
  35: 'text-[#c586c0]',
  36: 'text-[#9cdcfe]',
  37: 'text-[#cccccc]',
  90: 'text-[#858585]',
  91: 'text-[#f14c4c]',
  92: 'text-[#73c991]',
  93: 'text-[#cca700]',
  94: 'text-[#3794ff]',
  95: 'text-[#d16d9e]',
  96: 'text-[#4fc1ff]',
  97: 'text-white',
};

const BUILTIN_COMMANDS = [
  'ls',
  'cd',
  'pwd',
  'clear',
  'help',
  'node',
  'python',
  'gcc',
  'g++',
  'javac',
  'java',
  'go',
  'rustc',
  'php',
  'ruby',
  'git',
];

function renderAnsiText(input: string, defaultClass = 'text-[#cccccc]'): React.ReactNode {
  const regex = /\x1b\[([0-9;]*)m/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let colorClass = defaultClass;
  let isBold = false;
  let keyCounter = 0;

  let match = regex.exec(input);
  while (match !== null) {
    if (match.index > lastIdx) {
      nodes.push(
        <span
          key={keyCounter++}
          className={`${colorClass} ${isBold ? 'font-semibold' : ''}`}
        >
          {input.slice(lastIdx, match.index)}
        </span>
      );
    }

    const codes = (match[1] || '0').split(';').map((c) => Number(c));
    for (const code of codes) {
      if (code === 0) {
        colorClass = defaultClass;
        isBold = false;
      } else if (code === 1) {
        isBold = true;
      } else if (ANSI_COLOR_CLASS[code]) {
        colorClass = ANSI_COLOR_CLASS[code];
      }
    }

    lastIdx = regex.lastIndex;
    match = regex.exec(input);
  }

  if (lastIdx < input.length) {
    nodes.push(
      <span key={keyCounter++} className={`${colorClass} ${isBold ? 'font-semibold' : ''}`}>
        {input.slice(lastIdx)}
      </span>
    );
  }

  return nodes.length > 0 ? nodes : input;
}

function formatPromptPath(cwd?: string): string {
  return cwd ? `~/project/${cwd}` : '~/project';
}

export function TerminalPanel({
  activeTab,
  onSelectTab,
  isReadOnly,
  runningCmd,
  terminalSessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onCloseSession,
  onClearTerminal,
  onRunCommand,
  onAppendLocalEntry,
  outputLogs,
  problems,
  onOpenProblem,
  runtimes,
  workspacePaths,
  statusMsg,
  maximized,
  onToggleMaximize,
  onClosePanel,
}: {
  activeTab: BottomTab;
  onSelectTab: (tab: BottomTab) => void;
  isReadOnly: boolean;
  runningCmd: boolean;
  terminalSessions: TerminalSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewSession: (profile?: TerminalProfile) => void;
  onCloseSession: (id: string) => void;
  onClearTerminal: () => void;
  onRunCommand: (cmd: string) => Promise<void>;
  onAppendLocalEntry: (entry: Omit<TerminalEntry, 'id'>) => void;
  outputLogs: OutputRunEntry[];
  problems: ProblemMarker[];
  onOpenProblem: (problem: ProblemMarker) => void;
  runtimes: TerminalRuntimeInfo[];
  workspacePaths: string[];
  statusMsg: string;
  maximized: boolean;
  onToggleMaximize: () => void;
  onClosePanel: () => void;
}) {
  const [commandInput, setCommandInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [selectedProfile, setSelectedProfile] = useState<TerminalProfile>('bash');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const activeSession =
    terminalSessions.find((s) => s.id === activeSessionId) ?? terminalSessions[0];

  const completionCandidates = useMemo(
    () => Array.from(new Set([...BUILTIN_COMMANDS, ...workspacePaths])),
    [workspacePaths]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd || runningCmd || isReadOnly) return;

    if (cmd === 'clear' || cmd === 'cls') {
      onClearTerminal();
      setCommandInput('');
      return;
    }

    if (cmd === 'help') {
      const runtimeSummary = runtimes
        .map(
          (r) =>
            `  ${r.available ? '\x1b[32m✓\x1b[0m' : '\x1b[90m·\x1b[0m'} ${r.label.padEnd(18)} ${
              r.available ? r.version ?? r.command : 'not on host PATH'
            }`
        )
        .join('\n');
      onAppendLocalEntry({
        command: cmd,
        cwd: activeSession?.cwd ?? '',
        stdout: [
          '\x1b[36mVS Code Sandbox Terminal — Multi-Language Shell\x1b[0m',
          'Built-ins: cd <dir>, pwd, ls, clear, help | Shortcuts: Tab, ↑/↓, Ctrl+L, Ctrl+C',
          'Languages:',
          runtimeSummary,
        ].join('\n'),
        stderr: '',
        exit_code: 0,
        duration_ms: 0,
      });
      setCmdHistory((prev) => [cmd, ...prev.slice(0, 49)]);
      setHistoryIdx(-1);
      setCommandInput('');
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
      return;
    }

    setCmdHistory((prev) => [cmd, ...prev.slice(0, 49)]);
    setHistoryIdx(-1);
    setCommandInput('');
    await onRunCommand(cmd);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      onClearTerminal();
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      if (commandInput) {
        onAppendLocalEntry({
          command: `${commandInput}^C`,
          cwd: activeSession?.cwd ?? '',
          stdout: '',
          stderr: '',
          exit_code: 130,
          duration_ms: 0,
        });
        setCommandInput('');
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const parts = commandInput.split(/\s+/);
      const token = parts[parts.length - 1] ?? '';
      if (!token) return;
      const matches = completionCandidates.filter((c) =>
        c.toLowerCase().startsWith(token.toLowerCase())
      );
      if (matches.length === 1) {
        parts[parts.length - 1] = matches[0];
        setCommandInput(parts.join(' '));
      } else if (matches.length > 1) {
        onAppendLocalEntry({
          command: commandInput,
          cwd: activeSession?.cwd ?? '',
          stdout: matches.slice(0, 12).join('  '),
          stderr: '',
          exit_code: 0,
          duration_ms: 0,
        });
      }
      return;
    }
    if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
      e.preventDefault();
      const next = Math.min(cmdHistory.length - 1, historyIdx + 1);
      setHistoryIdx(next);
      setCommandInput(cmdHistory[next] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = historyIdx - 1;
      if (next < 0) {
        setHistoryIdx(-1);
        setCommandInput('');
      } else {
        setHistoryIdx(next);
        setCommandInput(cmdHistory[next] ?? '');
      }
    }
  }

  return (
    <div
      className={`flex shrink-0 flex-col border-t border-[#2b2b2b] bg-[#181818] ${
        maximized ? 'h-80' : 'h-56'
      }`}
    >
      {/* Panel Header Tabs (Exact RSCode / VS Code layout) */}
      <div className="flex items-center justify-between border-b border-[#2b2b2b] px-3 py-1">
        <div className="flex items-center gap-5 text-[11px] font-medium uppercase tracking-wider">
          <button
            type="button"
            onClick={() => onSelectTab('problems')}
            className={`flex items-center gap-1.5 py-1 ${
              activeTab === 'problems'
                ? 'border-b border-[#0078d4] text-white'
                : 'text-[#858585] hover:text-[#cccccc]'
            }`}
          >
            <span>Problems</span>
            <span
              className={`rounded-full px-1.5 text-[10px] ${
                problems.length > 0
                  ? 'bg-[#3c3c3c] text-white'
                  : 'bg-[#2a2a2a] text-[#cccccc]'
              }`}
            >
              {problems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('output')}
            className={`flex items-center gap-1.5 py-1 ${
              activeTab === 'output'
                ? 'border-b border-[#e7e7e7] text-white'
                : 'text-[#858585] hover:text-[#cccccc]'
            }`}
          >
            <span>Output</span>
            {outputLogs.length > 0 ? (
              <span className="rounded-full bg-[#0e639c] px-1.5 text-[10px] text-white">
                {outputLogs.length}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('debug')}
            className={`py-1 ${
              activeTab === 'debug'
                ? 'border-b border-[#e7e7e7] text-white'
                : 'text-[#858585] hover:text-[#cccccc]'
            }`}
          >
            Debug Console
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('terminal')}
            className={`py-1 ${
              activeTab === 'terminal'
                ? 'border-b border-[#e7e7e7] text-white'
                : 'text-[#858585] hover:text-[#cccccc]'
            }`}
          >
            Terminal
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[#cccccc]">
          {activeTab === 'terminal' ? (
            <>
              <select
                aria-label="Shell Profile"
                value={selectedProfile}
                onChange={(e) => {
                  const prof = e.target.value as TerminalProfile;
                  setSelectedProfile(prof);
                  onNewSession(prof);
                }}
                className="rounded border border-[#3c3c3c] bg-[#252526] px-2 py-0.5 text-[11px] text-[#cccccc] focus:outline-none"
                title="Launch Terminal Profile"
              >
                <option value="bash">+ bash</option>
                <option value="node">+ node (JS/TS)</option>
                <option value="python">+ python</option>
                <option value="c/c++">+ gcc / g++</option>
                <option value="java">+ java (jdk)</option>
                <option value="go">+ go</option>
                <option value="rust">+ rust</option>
              </select>
              <button
                type="button"
                onClick={() => onNewSession(selectedProfile)}
                title="New Terminal (Ctrl+Shift+`)"
                className="rounded p-1 hover:bg-[#333333]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onClearTerminal}
                title="Clear Terminal Output (Ctrl+L)"
                className="rounded p-1 hover:bg-[#333333]"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
              {terminalSessions.length > 1 ? (
                <button
                  type="button"
                  onClick={() => onCloseSession(activeSessionId)}
                  title="Kill Active Terminal Instance"
                  className="rounded p-1 hover:bg-[#333333] hover:text-[#f48771]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </>
          ) : null}

          <button
            type="button"
            onClick={onToggleMaximize}
            title={maximized ? 'Restore Panel Size' : 'Maximize Panel'}
            className="rounded p-1 hover:bg-[#333333]"
          >
            {maximized ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClosePanel}
            title="Close Panel"
            className="rounded p-1 hover:bg-[#333333]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Panel Body */}
      {activeTab === 'terminal' ? (
        <div className="flex flex-1 overflow-hidden">
          {/* Active Terminal Output + Interactive Prompt */}
          <div
            onClick={() => inputRef.current?.focus()}
            className="flex flex-1 cursor-text flex-col overflow-hidden px-3 py-2 font-mono text-[12px]"
          >
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {(activeSession?.entries ?? []).map((entry) => (
                <div key={entry.id}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="break-all">
                      <span className="text-[#4ec9b0]">workspace@team</span>
                      <span className="text-[#cccccc]">:</span>
                      <span className="text-[#569cd6]">
                        {formatPromptPath(entry.cwd)}
                      </span>
                      <span className="text-[#cccccc]">$ </span>
                      <span className="text-[#dcdcaa]">{entry.command}</span>
                    </span>
                    <span className="shrink-0 text-[10px] text-[#858585]">
                      {entry.exit_code === 0 ? (
                        <span className="text-[#4ec9b0]">exit=0</span>
                      ) : (
                        <span className="text-[#f48771]">exit={entry.exit_code}</span>
                      )}{' '}
                      ({entry.duration_ms}ms)
                    </span>
                  </div>
                  {entry.stdout ? (
                    <pre className="whitespace-pre-wrap break-words leading-5">
                      {renderAnsiText(entry.stdout, 'text-[#cccccc]')}
                    </pre>
                  ) : null}
                  {entry.stderr ? (
                    <pre className="whitespace-pre-wrap break-words leading-5">
                      {renderAnsiText(entry.stderr, 'text-[#f48771]')}
                    </pre>
                  ) : null}
                </div>
              ))}
              <div ref={endRef} />
            </div>

            {/* Installed Runtimes Quick Status Strip */}
            {runtimes.length > 0 ? (
              <div className="mt-1 flex items-center gap-1.5 overflow-x-auto border-t border-[#252526] pt-1 text-[10px] text-[#858585]">
                <span className="shrink-0 uppercase tracking-wider text-[#6a6a6a]">
                  Runtimes:
                </span>
                {runtimes
                  .filter((r) => r.id !== 'git')
                  .map((rt) => (
                    <button
                      key={rt.id}
                      type="button"
                      disabled={runningCmd || isReadOnly || !rt.available}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onRunCommand(
                          rt.id === 'java' ? 'javac -version' : `${rt.command} --version`
                        );
                      }}
                      title={
                        rt.available
                          ? `${rt.label}: ${rt.version ?? rt.command}`
                          : `${rt.label}: Not installed locally (enabled in Docker workspace)`
                      }
                      className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 ${
                        rt.available
                          ? 'bg-[#252526] text-[#cccccc] hover:bg-[#333333]'
                          : 'bg-[#1b1b1c] text-[#555555]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          rt.available ? 'bg-[#4ec9b0]' : 'bg-[#4a4a4a]'
                        }`}
                      />
                      {rt.command}
                    </button>
                  ))}
              </div>
            ) : null}

            {/* Interactive Prompt */}
            <form
              onSubmit={handleSubmit}
              className="mt-1 flex items-center gap-1.5 border-t border-[#2b2b2b] pt-1.5"
            >
              <span className="inline-flex shrink-0 items-center gap-1">
                <span className="text-[#4ec9b0]">workspace@team</span>
                <span className="text-[#cccccc]">:</span>
                <span className="text-[#569cd6]">
                  {formatPromptPath(activeSession?.cwd)}
                </span>
                <span className="text-[#cccccc]">$</span>
              </span>
              <input
                ref={inputRef}
                type="text"
                disabled={isReadOnly || runningCmd}
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  isReadOnly
                    ? 'Terminal disabled (workspace stopped or read-only)'
                    : runningCmd
                      ? 'Running command...'
                      : 'node, python, gcc, g++, javac, cd, ls, Tab autocomplete, help'
                }
                className="flex-1 bg-transparent text-[#cccccc] placeholder:text-[#5c5c5c] focus:outline-none"
              />
            </form>
          </div>

          {/* VS Code Right-Side Session Switcher Rail */}
          <div className="hidden w-36 shrink-0 flex-col border-l border-[#2b2b2b] bg-[#181818] py-1 md:flex">
            {terminalSessions.map((session, idx) => {
              const isSelected = session.id === activeSession?.id;
              return (
                <div
                  key={session.id}
                  onClick={() => onSelectSession(session.id)}
                  className={`group flex cursor-pointer items-center justify-between px-2.5 py-1 text-[11px] ${
                    isSelected
                      ? 'bg-[#37373d] text-white'
                      : 'text-[#cccccc] hover:bg-[#2a2d2e]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    <TerminalIcon className="h-3 w-3 shrink-0 text-[#4ec9b0]" />
                    <span className="truncate">
                      {idx + 1}: {session.name}
                    </span>
                  </span>
                  {terminalSessions.length > 1 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseSession(session.id);
                      }}
                      title="Kill Terminal"
                      className="hidden rounded p-0.5 text-[#858585] hover:bg-[#464647] hover:text-white group-hover:inline-flex"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : activeTab === 'output' ? (
        <div className="flex-1 space-y-2 overflow-y-auto px-3 py-2 font-mono text-[12px]">
          {outputLogs.length === 0 ? (
            <p className="text-[#858585]">
              Click ▶ Run in the editor toolbar to compile &amp; run any file (.js, .ts, .py,
              .c, .cpp, .java, .go, .rs, .php, .rb, .sh). Status: {statusMsg}
            </p>
          ) : (
            outputLogs.map((log) => (
              <div key={log.id} className="space-y-0.5">
                <p className="text-[#569cd6]">
                  [Running] {log.label}{' '}
                  {log.command ? (
                    <span className="text-[#858585]">({log.command})</span>
                  ) : null}
                </p>
                {log.stdout ? (
                  <pre className="whitespace-pre-wrap break-words leading-5">
                    {renderAnsiText(log.stdout, 'text-[#cccccc]')}
                  </pre>
                ) : null}
                {log.stderr ? (
                  <pre className="whitespace-pre-wrap break-words leading-5">
                    {renderAnsiText(log.stderr, 'text-[#f48771]')}
                  </pre>
                ) : null}
                <p className="text-[#569cd6]">
                  [Done] exited with code={log.exit_code} in{' '}
                  {(log.duration_ms / 1000).toFixed(3)} seconds
                </p>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'debug' ? (
        <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-[12px] text-[#858585]">
          Debug Console attached to isolated team sandbox. Status: {statusMsg}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-3 py-2 text-[12px]">
          {problems.length === 0 ? (
            <p className="text-[#858585]">No problems have been detected in the workspace.</p>
          ) : (
            <div className="space-y-1">
              {problems.map((p, idx) => (
                <button
                  key={`${p.file}-${p.startLineNumber}-${p.startColumn}-${idx}`}
                  type="button"
                  onClick={() => onOpenProblem(p)}
                  className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-[#2a2d2e]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {p.severity === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#f14c4c]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#cca700]" />
                    )}
                    <span className="truncate text-[#cccccc]">{p.message}</span>
                  </span>
                  <span className="ml-3 shrink-0 font-mono text-[11px] text-[#858585]">
                    {p.file} [{p.startLineNumber}, {p.startColumn}]
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
