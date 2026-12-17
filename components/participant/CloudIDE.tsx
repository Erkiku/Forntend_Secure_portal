'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import MonacoEditor from '@monaco-editor/react';
import {
  ArrowLeft,
  Bot,
  ChevronRight,
  Columns2,
  Database,
  Download,
  FileCode2,
  GitBranch,
  Lock,
  PanelBottom,
  Play,
  RefreshCw,
  Save,
  Search,
  Settings,
  Square,
  User,
  X,
} from 'lucide-react';
import { ServerCountdown, apiFetch, downloadApiFile } from '@/components/shared';
import { Badge, ConfirmDialog } from '@/components/ui';
import { AIAgentSidebar } from './ide/AIAgentSidebar';
import { ExplorerSidebar } from './ide/ExplorerSidebar';
import { FileTypeBadge, extractOutlineSymbols } from './ide/file-icons';
import {
  TerminalPanel,
  type BottomTab,
  type OutputRunEntry,
  type TerminalEntry,
  type TerminalProfile,
  type TerminalRuntimeInfo,
  type TerminalSession,
} from './ide/TerminalPanel';
import type {
  AIPatchProposal,
  DatabaseEngine,
  RuntimeTemplate,
  TeamBudgetSnapshot,
  TeamDatabase,
  TimerSnapshot,
  Workspace,
  WorkspaceFileContent,
  WorkspaceFileNode,
} from '@/types';

type ActivityTab = 'explorer' | 'search' | 'git' | 'database';

interface OpenTab {
  path: string;
  content: string;
  savedContent: string;
  hash: string;
  language: string;
}

const TEMPLATE_OPTIONS: Array<{ value: RuntimeTemplate; label: string }> = [
  { value: 'web-html', label: 'HTML / CSS / JS Web' },
  { value: 'node-express', label: 'Node.js + Express' },
  { value: 'nextjs', label: 'Next.js / TypeScript' },
  { value: 'python-flask', label: 'Python + Flask' },
  { value: 'blank', label: 'Blank Workspace' },
];

function flattenFilePaths(nodes: WorkspaceFileNode[]): string[] {
  const result: string[] = [];
  for (const n of nodes) {
    if (n.type === 'file') result.push(n.path);
    else if (n.children) result.push(...flattenFilePaths(n.children));
  }
  return result;
}

function extractFirstCodeBlock(markdown: string): string | null {
  const match = markdown.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
  return match ? match[1] : null;
}

function buildLivePreviewHtml(
  tabs: OpenTab[],
  cache: Map<string, WorkspaceFileContent>,
  template: RuntimeTemplate
): string {
  const getText = (name: string) =>
    tabs.find((t) => t.path === name)?.content ?? cache.get(name)?.content ?? '';

  const html = getText('index.html');
  if (!html) {
    return `<!DOCTYPE html><html><body style="background:#1e1e1e;color:#cccccc;font-family:sans-serif;padding:2rem;"><h3>Live Preview (${template})</h3><p>Create or edit <code>index.html</code> to see instant live previews.</p></body></html>`;
  }

  const css = getText('styles.css');
  const js = getText('app.js');
  let out = html;

  if (css) {
    out = out.replace(
      /<link[^>]+href=["']styles\.css["'][^>]*\/?>/i,
      `<style>\n${css}\n</style>`
    );
  }
  if (js) {
    out = out.replace(
      /<script[^>]+src=["']app\.js["'][^>]*><\/script>/i,
      `<script>\n${js}\n</script>`
    );
  }
  return out;
}

export function CloudIDE({
  initialWorkspace,
  initialFiles,
  timer,
  onWorkspaceChanged,
}: {
  initialWorkspace: Workspace;
  initialFiles: WorkspaceFileNode[];
  timer?: TimerSnapshot | null;
  onWorkspaceChanged?: (ws: Workspace) => void;
}) {
  const [workspace, setWorkspace] = useState<Workspace>(initialWorkspace);
  const [files, setFiles] = useState<WorkspaceFileNode[]>(initialFiles);
  const [activityTab, setActivityTab] = useState<ActivityTab>('explorer');
  const [showSidebar, setShowSidebar] = useState(true);
  const [showBottomPanel, setShowBottomPanel] = useState(true);
  const [bottomTab, setBottomTab] = useState<BottomTab>('terminal');
  const [bottomMaximized, setBottomMaximized] = useState(false);
  const [showPreview, setShowPreview] = useState(
    initialWorkspace.runtime_template === 'web-html'
  );
  const [showAIAgent, setShowAIAgent] = useState(true);
  const [previewHtml, setPreviewHtml] = useState('');

  // Template switch confirmation
  const [pendingTemplate, setPendingTemplate] = useState<RuntimeTemplate | null>(null);
  const [switchingTemplate, setSwitchingTemplate] = useState(false);

  // Editor & Fast File Cache
  const fileCacheRef = useRef<Map<string, WorkspaceFileContent>>(new Map());
  const editorRef = useRef<{
    revealLineInCenter: (line: number) => void;
    setPosition: (pos: { lineNumber: number; column: number }) => void;
    focus: () => void;
  } | null>(null);
  const [openTabs, setOpenTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });
  const [saving, setSaving] = useState(false);
  const initialPrefetchDoneRef = useRef(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<
    Array<{ path: string; line: number; preview: string }>
  >([]);

  // Multi-session Terminal & Output state
  const [runningCmd, setRunningCmd] = useState(false);
  const [runtimes, setRuntimes] = useState<TerminalRuntimeInfo[]>([]);
  const [terminalSessions, setTerminalSessions] = useState<TerminalSession[]>([
    {
      id: 'term-1',
      name: 'bash',
      profile: 'bash',
      cwd: '',
      entries: [
        {
          id: 'welcome',
          command: 'workspace --status',
          cwd: '',
          stdout: `Connected to isolated team sandbox (${initialWorkspace.storage_id} | ${initialWorkspace.runtime_template})`,
          stderr: '',
          exit_code: 0,
          duration_ms: 0,
        },
      ],
    },
  ]);
  const [activeSessionId, setActiveSessionId] = useState('term-1');
  const [outputLogs, setOutputLogs] = useState<OutputRunEntry[]>([]);

  // Git & Database state
  const [gitInfo, setGitInfo] = useState<{
    initialized: boolean;
    branch: string;
    changes: string[];
    diff: string;
  } | null>(null);
  const [commitMsg, setCommitMsg] = useState('');
  const [databases, setDatabases] = useState<TeamDatabase[]>([]);

  // Right-side AI Agent state
  const [aiBudget, setAiBudget] = useState<TeamBudgetSnapshot | null>(null);
  const [aiSending, setAiSending] = useState(false);
  const [proposals, setProposals] = useState<AIPatchProposal[]>([]);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('Ready');

  const activeTab = useMemo(
    () => openTabs.find((t) => t.path === activePath) ?? null,
    [openTabs, activePath]
  );

  const dirtyPaths = useMemo(
    () => new Set(openTabs.filter((t) => t.content !== t.savedContent).map((t) => t.path)),
    [openTabs]
  );

  const allWorkspacePaths = useMemo(() => flattenFilePaths(files), [files]);

  const outlineSymbols = useMemo(
    () =>
      activeTab ? extractOutlineSymbols(activeTab.content, activeTab.language) : [],
    [activeTab]
  );

  const isReadOnly = workspace.is_read_only || workspace.status !== 'running';

  const loadAIAgentState = useCallback(async () => {
    try {
      const [budgetRes, patchRes, runtimeRes] = await Promise.all([
        apiFetch<TeamBudgetSnapshot>('/api/participant/ai-budget'),
        apiFetch<{ proposals: AIPatchProposal[] }>('/api/ai/patch'),
        apiFetch<{ runtimes: TerminalRuntimeInfo[] }>('/api/workspaces/terminal').catch(
          () => ({ runtimes: [] as TerminalRuntimeInfo[] })
        ),
      ]);
      setAiBudget(budgetRes);
      setProposals(patchRes.proposals);
      if (runtimeRes.runtimes.length > 0) {
        setRuntimes(runtimeRes.runtimes);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const openFile = useCallback(async (filePath: string) => {
    const cached = fileCacheRef.current.get(filePath);
    if (cached) {
      setOpenTabs((prev) =>
        prev.some((t) => t.path === cached.path)
          ? prev
          : [
              ...prev,
              {
                path: cached.path,
                content: cached.content,
                savedContent: cached.content,
                hash: cached.hash,
                language: cached.language,
              },
            ]
      );
      setActivePath(cached.path);
      return;
    }

    try {
      const res = await apiFetch<{ file: WorkspaceFileContent }>(
        `/api/workspaces/files?path=${encodeURIComponent(filePath)}`
      );
      fileCacheRef.current.set(res.file.path, res.file);
      setOpenTabs((prev) =>
        prev.some((t) => t.path === res.file.path)
          ? prev
          : [
              ...prev,
              {
                path: res.file.path,
                content: res.file.content,
                savedContent: res.file.content,
                hash: res.file.hash,
                language: res.file.language,
              },
            ]
      );
      setActivePath(res.file.path);
      setBannerError(null);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to open file.');
    }
  }, []);

  // Parallel prefetch starter files into cache on mount for instant 0ms tab switching
  useEffect(() => {
    if (initialPrefetchDoneRef.current) return;
    initialPrefetchDoneRef.current = true;

    const allPaths = flattenFilePaths(files).slice(0, 12);
    const starterPath =
      allPaths.find((p) => p === 'index.html') ??
      allPaths.find((p) => p === 'app.py') ??
      allPaths.find((p) => p === 'index.js') ??
      allPaths.find((p) => p === 'src/app/page.tsx') ??
      allPaths[0];

    void (async () => {
      await Promise.all(
        allPaths.map(async (p) => {
          if (fileCacheRef.current.has(p)) return;
          try {
            const res = await apiFetch<{ file: WorkspaceFileContent }>(
              `/api/workspaces/files?path=${encodeURIComponent(p)}`
            );
            fileCacheRef.current.set(res.file.path, res.file);
          } catch {
            // ignore individual prefetch failure
          }
        })
      );

      if (starterPath) {
        await openFile(starterPath);
      }
      setPreviewHtml(
        buildLivePreviewHtml([], fileCacheRef.current, workspace.runtime_template)
      );
    })();

    void loadAIAgentState();
  }, [files, openFile, loadAIAgentState, workspace.runtime_template]);

  // Debounced instant local Live Preview whenever open tabs change
  useEffect(() => {
    if (!showPreview) return;
    const handle = setTimeout(() => {
      setPreviewHtml(
        buildLivePreviewHtml(openTabs, fileCacheRef.current, workspace.runtime_template)
      );
    }, 120);
    return () => clearTimeout(handle);
  }, [openTabs, showPreview, workspace.runtime_template]);

  const saveActiveFile = useCallback(async () => {
    if (!activeTab || isReadOnly) return;
    setSaving(true);
    setStatusMsg(`Saving ${activeTab.path}...`);
    try {
      const res = await apiFetch<{ file: WorkspaceFileContent }>('/api/workspaces/files', {
        method: 'PUT',
        body: JSON.stringify({
          path: activeTab.path,
          content: activeTab.content,
        }),
      });
      fileCacheRef.current.set(res.file.path, res.file);
      setOpenTabs((prev) =>
        prev.map((t) =>
          t.path === res.file.path
            ? {
                ...t,
                content: res.file.content,
                savedContent: res.file.content,
                hash: res.file.hash,
              }
            : t
        )
      );
      setStatusMsg(`Saved ${res.file.path}`);
      setBannerError(null);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to save file.');
      setStatusMsg('Save failed');
    } finally {
      setSaving(false);
    }
  }, [activeTab, isReadOnly]);

  // Ctrl+S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveActiveFile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveActiveFile]);

  const loadSidePanelData = useCallback(async (tab: ActivityTab) => {
    try {
      if (tab === 'git') {
        const res = await apiFetch<{
          git: { initialized: boolean; branch: string; changes: string[]; diff: string };
        }>('/api/workspaces/git');
        setGitInfo(res.git);
      } else if (tab === 'database') {
        const res = await apiFetch<{ databases: TeamDatabase[] }>(
          '/api/workspaces/database'
        );
        setDatabases(res.databases);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Panel load failed.');
    }
  }, []);

  useEffect(() => {
    if (activityTab === 'git' || activityTab === 'database') {
      void loadSidePanelData(activityTab);
    }
  }, [activityTab, loadSidePanelData]);

  async function handleRunActiveFile() {
    if (!activeTab || isReadOnly) return;
    if (activeTab.content !== activeTab.savedContent) {
      await saveActiveFile();
    }

    if (activeTab.language === 'html' || activeTab.path.endsWith('.html')) {
      setShowPreview(true);
      setPreviewHtml(
        buildLivePreviewHtml(openTabs, fileCacheRef.current, workspace.runtime_template)
      );
      setStatusMsg('Live HTML preview updated');
      return;
    }

    setShowBottomPanel(true);
    setBottomTab('output');
    setRunningCmd(true);

    try {
      const res = await apiFetch<{
        result: {
          stdout: string;
          stderr: string;
          exit_code: number;
          duration_ms: number;
          cwd: string;
        };
        files: WorkspaceFileNode[];
        resolved_command?: string;
        runtime_label?: string | null;
      }>('/api/workspaces/terminal', {
        method: 'POST',
        body: JSON.stringify({ run_file: activeTab.path }),
      });
      setFiles(res.files);
      setOutputLogs((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          label: `${res.runtime_label ?? activeTab.language} — ${activeTab.path}`,
          command: res.resolved_command,
          ...res.result,
        },
      ]);
      setStatusMsg(`Executed ${activeTab.path} (exit ${res.result.exit_code})`);
    } catch (err) {
      setOutputLogs((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          label: activeTab.path,
          stdout: '',
          stderr: err instanceof Error ? err.message : 'Execution failed.',
          exit_code: 1,
          duration_ms: 0,
        },
      ]);
    } finally {
      setRunningCmd(false);
    }
  }

  async function confirmSwitchTemplate() {
    if (!pendingTemplate) return;
    setSwitchingTemplate(true);
    setBannerError(null);
    try {
      const res = await apiFetch<{ workspace: Workspace; files: WorkspaceFileNode[] }>(
        '/api/workspaces/template',
        {
          method: 'PATCH',
          body: JSON.stringify({
            runtime_template: pendingTemplate,
            reset_files: true,
          }),
        }
      );

      fileCacheRef.current.clear();
      setWorkspace(res.workspace);
      setFiles(res.files);
      setOpenTabs([]);
      setActivePath(null);
      setShowPreview(res.workspace.runtime_template === 'web-html');
      onWorkspaceChanged?.(res.workspace);
      setStatusMsg(`Switched runtime to ${res.workspace.runtime_template}`);
      setPendingTemplate(null);

      const allPaths = flattenFilePaths(res.files);
      await Promise.all(
        allPaths.slice(0, 10).map(async (p) => {
          const fileRes = await apiFetch<{ file: WorkspaceFileContent }>(
            `/api/workspaces/files?path=${encodeURIComponent(p)}`
          );
          fileCacheRef.current.set(fileRes.file.path, fileRes.file);
        })
      );

      const starter =
        allPaths.find((p) => p === 'index.html') ??
        allPaths.find((p) => p === 'app.py') ??
        allPaths.find((p) => p === 'index.js') ??
        allPaths[0];
      if (starter) {
        await openFile(starter);
      }
    } catch (err) {
      setPendingTemplate(null);
      setBannerError(err instanceof Error ? err.message : 'Failed to switch template.');
    } finally {
      setSwitchingTemplate(false);
    }
  }

  async function handleCreateEntry(path: string, type: 'file' | 'directory') {
    if (isReadOnly) return;
    try {
      const res = await apiFetch<{
        entry: { path: string; type: 'file' | 'directory' };
        files: WorkspaceFileNode[];
      }>('/api/workspaces/files', {
        method: 'POST',
        body: JSON.stringify({ path, type, content: '' }),
      });
      setFiles(res.files);
      if (res.entry.type === 'file') {
        await openFile(res.entry.path);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Create failed.');
    }
  }

  async function handleDeleteEntry(targetPath: string) {
    if (isReadOnly) return;
    try {
      const res = await apiFetch<{ files: WorkspaceFileNode[] }>(
        `/api/workspaces/files?path=${encodeURIComponent(targetPath)}`,
        { method: 'DELETE' }
      );
      fileCacheRef.current.delete(targetPath);
      setFiles(res.files);
      setOpenTabs((prev) => {
        const next = prev.filter((t) => t.path !== targetPath);
        if (activePath === targetPath) {
          setActivePath(next[0]?.path ?? null);
        }
        return next;
      });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{
        matches: Array<{ path: string; line: number; preview: string }>;
      }>(`/api/workspaces/files?search=${encodeURIComponent(searchQuery)}`);
      setSearchMatches(res.matches);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Search failed.');
    }
  }

  async function handleRunTerminalCommand(cmd: string) {
    const activeSession =
      terminalSessions.find((s) => s.id === activeSessionId) ?? terminalSessions[0];
    const currentCwd = activeSession?.cwd ?? '';
    setRunningCmd(true);
    try {
      const res = await apiFetch<{
        result: {
          stdout: string;
          stderr: string;
          exit_code: number;
          duration_ms: number;
          cwd: string;
        };
        files: WorkspaceFileNode[];
      }>('/api/workspaces/terminal', {
        method: 'POST',
        body: JSON.stringify({ command: cmd, cwd: currentCwd }),
      });
      setFiles(res.files);
      setTerminalSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                cwd: res.result.cwd,
                entries: [
                  ...s.entries,
                  {
                    id: `${Date.now()}`,
                    command: cmd,
                    cwd: currentCwd,
                    stdout: res.result.stdout,
                    stderr: res.result.stderr,
                    exit_code: res.result.exit_code,
                    duration_ms: res.result.duration_ms,
                  },
                ],
              }
            : s
        )
      );
    } catch (err) {
      setTerminalSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                entries: [
                  ...s.entries,
                  {
                    id: `${Date.now()}`,
                    command: cmd,
                    cwd: currentCwd,
                    stdout: '',
                    stderr: err instanceof Error ? err.message : 'Command failed.',
                    exit_code: 1,
                    duration_ms: 0,
                  },
                ],
              }
            : s
        )
      );
    } finally {
      setRunningCmd(false);
    }
  }

  async function handleTogglePower() {
    const action = workspace.status === 'running' ? 'stop' : 'start';
    try {
      const res = await apiFetch<{ workspace: Workspace }>(`/api/workspaces/${action}`, {
        method: 'POST',
      });
      setWorkspace(res.workspace);
      onWorkspaceChanged?.(res.workspace);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Power toggle failed.');
    }
  }

  async function handleGitCommit(e: React.FormEvent) {
    e.preventDefault();
    if (!commitMsg.trim() || isReadOnly) return;
    try {
      const res = await apiFetch<{
        git: { initialized: boolean; branch: string; changes: string[]; diff: string };
      }>('/api/workspaces/git', {
        method: 'POST',
        body: JSON.stringify({ message: commitMsg }),
      });
      setGitInfo(res.git);
      setCommitMsg('');
      setStatusMsg('Git commit saved');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Git commit failed.');
    }
  }

  async function handleProvisionDb(engine: DatabaseEngine) {
    try {
      await apiFetch('/api/workspaces/database', {
        method: 'POST',
        body: JSON.stringify({ engine }),
      });
      await loadSidePanelData('database');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Database provisioning failed.');
    }
  }

  async function handleSendAIPrompt(promptText: string) {
    const reqId = `ide_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setAiSending(true);
    setBannerError(null);
    try {
      const contextSnippet = activeTab
        ? `Active File: ${activeTab.path}\nLanguage: ${activeTab.language}\n\n${activeTab.content.slice(0, 8000)}`
        : undefined;

      const res = await apiFetch<{
        request_id: string;
        reply: string;
        budget: TeamBudgetSnapshot;
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          request_id: reqId,
          prompt: promptText,
          context: contextSnippet,
        }),
      });
      setAiBudget(res.budget);
      return { request_id: res.request_id, reply: res.reply };
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'AI Gateway rejected request.');
      return null;
    } finally {
      setAiSending(false);
    }
  }

  async function handleProposePatch(requestId: string, reply: string) {
    if (!activeTab) return;
    const code = extractFirstCodeBlock(reply) ?? reply;
    try {
      await apiFetch('/api/ai/patch', {
        method: 'POST',
        body: JSON.stringify({
          request_id: requestId,
          file_path: activeTab.path,
          original_hash: activeTab.hash,
          proposed_content: code,
          summary: `Proposed update for ${activeTab.path}`,
        }),
      });
      await loadAIAgentState();
      setStatusMsg(`Patch queued for ${activeTab.path}`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to create patch proposal.');
    }
  }

  async function handlePatchDecision(proposalId: string, decision: 'apply' | 'reject') {
    try {
      const res = await apiFetch<{ file?: WorkspaceFileContent }>(
        `/api/ai/patch/${decision}`,
        {
          method: 'POST',
          body: JSON.stringify({ proposal_id: proposalId }),
        }
      );

      if (decision === 'apply' && res.file) {
        fileCacheRef.current.set(res.file.path, res.file);
        setOpenTabs((prev) =>
          prev.map((t) =>
            t.path === res.file!.path
              ? {
                  ...t,
                  content: res.file!.content,
                  savedContent: res.file!.content,
                  hash: res.file!.hash,
                }
              : t
          )
        );
        setStatusMsg(`Applied AI patch to ${res.file.path}`);
      }
      await loadAIAgentState();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : `Patch ${decision} failed.`);
    }
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#1e1e1e] text-[#cccccc]">
      {/* Top VS Code Title & Menu Bar */}
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-[#252526] bg-[#323233] px-3 text-[12px]">
        <div className="flex items-center gap-3">
          <Link
            href="/participant/workspace"
            className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium text-[#e0e0e0] hover:bg-[#464647]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Launcher
          </Link>

          <div className="hidden items-center gap-3 text-[11px] text-[#cccccc] md:flex">
            <button
              type="button"
              onClick={() => void saveActiveFile()}
              className="rounded px-1.5 py-0.5 hover:bg-[#464647]"
            >
              File
            </button>
            <button
              type="button"
              onClick={() => setShowSidebar((v) => !v)}
              className="rounded px-1.5 py-0.5 hover:bg-[#464647]"
            >
              View
            </button>
            <button
              type="button"
              onClick={() => void handleRunActiveFile()}
              className="rounded px-1.5 py-0.5 hover:bg-[#464647]"
            >
              Run
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBottomPanel(true);
                setBottomTab('terminal');
              }}
              className="rounded px-1.5 py-0.5 hover:bg-[#464647]"
            >
              Terminal
            </button>
          </div>

          <select
            aria-label="Switch IDE Runtime Template"
            disabled={isReadOnly || switchingTemplate}
            value={workspace.runtime_template}
            onChange={(e) => {
              const next = e.target.value as RuntimeTemplate;
              if (next !== workspace.runtime_template) {
                setPendingTemplate(next);
              }
            }}
            className="rounded border border-[#454545] bg-[#252526] px-2 py-0.5 text-[11px] text-[#7dd3fc] focus:outline-none disabled:opacity-50"
          >
            {TEMPLATE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="hidden text-[11px] text-[#cccccc] lg:block">
          {activeTab ? `${activeTab.path} — ` : ''}
          Team Workspace ({workspace.storage_id})
        </div>

        <div className="flex items-center gap-2">
          {timer?.stage_number ? (
            <div className="hidden scale-90 xl:block">
              <ServerCountdown timer={timer} />
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              void downloadApiFile('/api/workspaces/export-zip', 'workspace-project.zip').catch(
                (err) =>
                  setBannerError(err instanceof Error ? err.message : 'ZIP export failed.')
              );
            }}
            className="inline-flex items-center gap-1 rounded border border-[#454545] bg-[#252526] px-2 py-0.5 text-[11px] hover:bg-[#3c3c3c]"
          >
            <Download className="h-3 w-3" />
            ZIP
          </button>

          {workspace.status !== 'frozen' ? (
            <button
              type="button"
              onClick={() => void handleTogglePower()}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                workspace.status === 'running'
                  ? 'bg-rose-600/80 text-white hover:bg-rose-600'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              {workspace.status === 'running' ? (
                <>
                  <Square className="h-2.5 w-2.5" /> Stop
                </>
              ) : (
                <>
                  <Play className="h-2.5 w-2.5" /> Start
                </>
              )}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-rose-400">
              <Lock className="h-3 w-3" /> Frozen
            </span>
          )}
        </div>
      </header>

      {bannerError ? (
        <div className="flex items-center justify-between border-b border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-xs text-rose-200">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="text-rose-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Workbench Area */}
      <div className="flex flex-1 min-h-0">
        {/* Authentic VS Code Activity Bar (#333333) */}
        <div className="flex w-12 shrink-0 flex-col items-center justify-between border-r border-[#252526] bg-[#333333] py-2">
          <div className="flex w-full flex-col items-center gap-1">
            {(
              [
                { id: 'explorer', icon: FileCode2, label: 'Explorer (Files)' },
                { id: 'search', icon: Search, label: 'Search' },
                { id: 'git', icon: GitBranch, label: 'Source Control' },
                { id: 'database', icon: Database, label: 'Databases' },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = showSidebar && activityTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    if (showSidebar && activityTab === item.id) {
                      setShowSidebar(false);
                    } else {
                      setActivityTab(item.id);
                      setShowSidebar(true);
                    }
                  }}
                  className={`relative flex h-11 w-full items-center justify-center transition ${
                    active ? 'text-white' : 'text-[#858585] hover:text-white'
                  }`}
                >
                  {active ? (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] bg-white" />
                  ) : null}
                  <Icon className="h-5 w-5" />
                  {item.id === 'git' && (gitInfo?.changes.length ?? 0) > 0 ? (
                    <span className="absolute right-2 bottom-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#007acc] px-1 text-[9px] font-bold text-white">
                      {gitInfo!.changes.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-3 pb-1 text-[#858585]">
            <Link
              href="/participant/dashboard"
              title="Participant Profile & Dashboard"
              className="hover:text-white"
            >
              <User className="h-5 w-5" />
            </Link>
            <button
              type="button"
              title="Toggle Bottom Panel"
              onClick={() => setShowBottomPanel((v) => !v)}
              className="hover:text-white"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Left Sidebar (#252526) */}
        {showSidebar ? (
          <aside className="w-60 shrink-0 overflow-hidden border-r border-[#1e1e1e] bg-[#252526]">
            {activityTab === 'explorer' ? (
              <ExplorerSidebar
                workspaceLabel={workspace.runtime_template}
                files={files}
                openTabs={openTabs.map((t) => ({
                  path: t.path,
                  dirty: t.content !== t.savedContent,
                }))}
                activePath={activePath}
                dirtyPaths={dirtyPaths}
                outlineSymbols={outlineSymbols}
                isReadOnly={isReadOnly}
                onOpenFile={(p) => void openFile(p)}
                onCloseTab={(p) => {
                  setOpenTabs((prev) => {
                    const next = prev.filter((t) => t.path !== p);
                    if (activePath === p) {
                      setActivePath(next[0]?.path ?? null);
                    }
                    return next;
                  });
                }}
                onCreateEntry={handleCreateEntry}
                onDeleteEntry={handleDeleteEntry}
                onJumpToLine={(line) => {
                  editorRef.current?.revealLineInCenter(line);
                  editorRef.current?.setPosition({ lineNumber: line, column: 1 });
                  editorRef.current?.focus();
                }}
              />
            ) : activityTab === 'search' ? (
              <div className="space-y-3 p-3 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#bbbbbb]">
                  Search
                </p>
                <form onSubmit={handleSearch} className="flex gap-1">
                  <input
                    type="text"
                    placeholder="Search files..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="flex-1 rounded border border-[#3c3c3c] bg-[#1e1e1e] px-2 py-1 text-xs text-white focus:border-[#007acc] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-[#0e639c] px-2 py-1 text-xs text-white"
                  >
                    Go
                  </button>
                </form>
                <div className="space-y-1">
                  {searchMatches.map((m, idx) => (
                    <button
                      key={`${m.path}-${m.line}-${idx}`}
                      type="button"
                      onClick={() => void openFile(m.path)}
                      className="block w-full rounded px-2 py-1.5 text-left hover:bg-[#2a2d2e]"
                    >
                      <p className="font-mono text-[11px] text-[#7dd3fc]">
                        {m.path}:{m.line}
                      </p>
                      <p className="truncate text-[#cccccc]">{m.preview}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : activityTab === 'git' ? (
              <div className="space-y-3 p-3 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#bbbbbb]">
                  Source Control ({gitInfo?.branch ?? 'main'})
                </p>
                <form onSubmit={handleGitCommit} className="space-y-2">
                  <input
                    type="text"
                    placeholder="Message (Ctrl+Enter to commit)"
                    value={commitMsg}
                    onChange={(e) => setCommitMsg(e.target.value)}
                    disabled={isReadOnly}
                    className="w-full rounded border border-[#3c3c3c] bg-[#1e1e1e] px-2 py-1 text-xs text-white focus:border-[#007acc] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isReadOnly}
                    className="w-full rounded bg-[#0e639c] py-1 text-xs font-medium text-white hover:bg-[#1177bb]"
                  >
                    Commit
                  </button>
                </form>
                <div className="space-y-1">
                  <p className="text-[11px] text-[#858585]">Changes</p>
                  {gitInfo?.changes.length ? (
                    gitInfo.changes.map((line) => (
                      <p key={line} className="font-mono text-[11px] text-amber-300">
                        {line}
                      </p>
                    ))
                  ) : (
                    <p className="text-[#858585]">No uncommitted changes.</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3 p-3 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#bbbbbb]">
                  Team Databases
                </p>
                <div className="grid gap-1.5">
                  {(['postgresql', 'mysql', 'mongodb'] as const).map((engine) => (
                    <button
                      key={engine}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => void handleProvisionDb(engine)}
                      className="rounded border border-[#3c3c3c] bg-[#1e1e1e] px-2.5 py-1.5 text-left text-xs uppercase text-[#cccccc] hover:bg-[#2a2d2e]"
                    >
                      + Provision {engine}
                    </button>
                  ))}
                </div>
                <div className="space-y-2 pt-1">
                  {databases.map((db) => (
                    <div
                      key={db.id}
                      className="rounded border border-[#333333] bg-[#1e1e1e] p-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold uppercase text-[#7dd3fc]">
                          {db.engine}
                        </span>
                        <Badge variant="success">{db.status}</Badge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[#cccccc]">
                        {db.host}:{db.port}/{db.database_name}
                      </p>
                      <p className="font-mono text-[10px] text-[#858585]">
                        user: {db.username}
                      </p>
                      <p className="truncate font-mono text-[10px] text-[#858585]">
                        ref: {db.secret_reference}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        ) : null}

        {/* Center Editor + Preview + Bottom Panel */}
        <div className="flex flex-1 flex-col min-w-0">
          {/* VS Code Editor Tabs + Top-Right Action Icons (▶ Run, Split Preview, AI Agent, Save) */}
          <div className="flex h-9 shrink-0 items-center justify-between bg-[#252526]">
            <div className="flex h-full items-center overflow-x-auto">
              {openTabs.map((tab) => {
                const dirty = tab.content !== tab.savedContent;
                const isActive = tab.path === activePath;
                return (
                  <div
                    key={tab.path}
                    onClick={() => setActivePath(tab.path)}
                    className={`group flex h-full cursor-pointer items-center gap-2 border-r border-[#1e1e1e] px-3 text-[12px] ${
                      isActive
                        ? 'bg-[#1e1e1e] text-white'
                        : 'bg-[#2d2d2d] text-[#969696] hover:bg-[#2a2d2e]'
                    }`}
                  >
                    <FileTypeBadge name={tab.path} />
                    <span className={dirty ? 'text-amber-200' : ''}>
                      {tab.path.split('/').pop()}
                    </span>
                    {dirty ? (
                      <span className="text-[10px] font-bold text-amber-400">M</span>
                    ) : null}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenTabs((prev) => {
                          const next = prev.filter((t) => t.path !== tab.path);
                          if (isActive) {
                            setActivePath(next[0]?.path ?? null);
                          }
                          return next;
                        });
                      }}
                      className="rounded p-0.5 opacity-70 hover:bg-[#464647] hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Editor Top-Right Controls (matching reference screenshots!) */}
            <div className="flex items-center gap-1 px-2 text-[#cccccc]">
              <button
                type="button"
                title="Run Active File"
                disabled={!activeTab || isReadOnly || runningCmd}
                onClick={() => void handleRunActiveFile()}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-emerald-400 hover:bg-[#3c3c3c] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Run
              </button>
              <button
                type="button"
                title="Save (Ctrl+S)"
                disabled={!activeTab || isReadOnly || saving}
                onClick={() => void saveActiveFile()}
                className="rounded p-1.5 hover:bg-[#3c3c3c] disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Toggle Live Preview Split"
                onClick={() => setShowPreview((v) => !v)}
                className={`rounded p-1.5 hover:bg-[#3c3c3c] ${
                  showPreview ? 'text-[#38bdf8]' : ''
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Toggle Terminal Panel"
                onClick={() => setShowBottomPanel((v) => !v)}
                className={`rounded p-1.5 hover:bg-[#3c3c3c] ${
                  showBottomPanel ? 'text-[#38bdf8]' : ''
                }`}
              >
                <PanelBottom className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Toggle Right-Side AI Agent"
                onClick={() => setShowAIAgent((v) => !v)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium hover:bg-[#3c3c3c] ${
                  showAIAgent ? 'bg-[#0e639c] text-white' : 'text-[#cccccc]'
                }`}
              >
                <Bot className="h-3.5 w-3.5" />
                AI Agent
              </button>
            </div>
          </div>

          {/* Breadcrumbs Bar (exact VS Code detail) */}
          {activeTab ? (
            <div className="flex h-6 shrink-0 items-center gap-1 border-b border-[#252526] bg-[#1e1e1e] px-3 text-[11px] text-[#858585]">
              {activeTab.path.split('/').map((seg, idx, arr) => (
                <React.Fragment key={`${seg}-${idx}`}>
                  {idx > 0 ? <ChevronRight className="h-3 w-3" /> : null}
                  <span
                    className={
                      idx === arr.length - 1 ? 'text-[#cccccc]' : 'hover:text-white'
                    }
                  >
                    {seg}
                  </span>
                </React.Fragment>
              ))}
              {outlineSymbols[0] ? (
                <>
                  <ChevronRight className="h-3 w-3" />
                  <span className="text-[#9cdcfe]">{outlineSymbols[0].name}</span>
                </>
              ) : null}
            </div>
          ) : null}

          {/* Monaco Editor + Instant Live Preview */}
          <div className="flex flex-1 min-h-0">
            <div className="flex-1 min-w-0 bg-[#1e1e1e]">
              {activeTab ? (
                <MonacoEditor
                  height="100%"
                  theme="vs-dark"
                  language={activeTab.language}
                  value={activeTab.content}
                  loading={
                    <div className="flex h-full items-center justify-center bg-[#1e1e1e] text-xs text-[#858585]">
                      Initializing Monaco Editor...
                    </div>
                  }
                  options={{
                    readOnly: isReadOnly,
                    minimap: { enabled: true },
                    fontSize: 13,
                    tabSize: 2,
                    smoothScrolling: true,
                    cursorBlinking: 'smooth',
                    renderLineHighlight: 'all',
                    bracketPairColorization: { enabled: true },
                    automaticLayout: true,
                    scrollBeyondLastLine: false,
                  }}
                  onMount={(editor) => {
                    editorRef.current = editor;
                    editor.onDidChangeCursorPosition((ev) => {
                      setCursorPos({
                        line: ev.position.lineNumber,
                        column: ev.position.column,
                      });
                    });
                  }}
                  onChange={(value) => {
                    const nextVal = value ?? '';
                    setOpenTabs((prev) =>
                      prev.map((t) =>
                        t.path === activeTab.path ? { ...t, content: nextVal } : t
                      )
                    );
                  }}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-[#858585]">
                  <p>Select a file from Explorer or create a new file.</p>
                </div>
              )}
            </div>

            {showPreview ? (
              <div className="flex w-[38%] flex-col border-l border-[#2b2b2b] bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-1 text-[11px] text-slate-700">
                  <span className="truncate font-mono">
                    https://{workspace.storage_id}.preview.local
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewHtml(
                        buildLivePreviewHtml(
                          openTabs,
                          fileCacheRef.current,
                          workspace.runtime_template
                        )
                      )
                    }
                    className="rounded p-1 hover:bg-slate-200"
                    title="Refresh preview"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
                <iframe
                  title="Workspace Live Preview"
                  sandbox="allow-scripts"
                  srcDoc={previewHtml}
                  className="h-full w-full flex-1 bg-white"
                />
              </div>
            ) : null}
          </div>

          {/* Bottom Terminal / Output / Problems Panel */}
          {showBottomPanel ? (
            <TerminalPanel
              activeTab={bottomTab}
              onSelectTab={setBottomTab}
              isReadOnly={isReadOnly}
              runningCmd={runningCmd}
              terminalSessions={terminalSessions}
              activeSessionId={activeSessionId}
              onSelectSession={setActiveSessionId}
              onNewSession={(profile: TerminalProfile = 'bash') => {
                const id = `term-${Date.now()}`;
                const welcomeCmd =
                  profile === 'python'
                    ? 'python --version'
                    : profile === 'node'
                      ? 'node -v'
                      : profile === 'c/c++'
                        ? 'gcc --version'
                        : profile === 'java'
                          ? 'javac -version'
                          : profile === 'go'
                            ? 'go version'
                            : profile === 'rust'
                              ? 'rustc --version'
                              : '';
                setTerminalSessions((prev) => [
                  ...prev,
                  {
                    id,
                    name: profile,
                    profile,
                    cwd: '',
                    entries: [],
                  },
                ]);
                setActiveSessionId(id);
                if (welcomeCmd) {
                  setTimeout(() => {
                    void apiFetch<{
                      result: {
                        stdout: string;
                        stderr: string;
                        exit_code: number;
                        duration_ms: number;
                        cwd: string;
                      };
                    }>('/api/workspaces/terminal', {
                      method: 'POST',
                      body: JSON.stringify({ command: welcomeCmd, cwd: '' }),
                    })
                      .then((res) => {
                        setTerminalSessions((prev) =>
                          prev.map((s) =>
                            s.id === id
                              ? {
                                  ...s,
                                  entries: [
                                    ...s.entries,
                                    {
                                      id: `${Date.now()}`,
                                      command: welcomeCmd,
                                      ...res.result,
                                    },
                                  ],
                                }
                              : s
                          )
                        );
                      })
                      .catch(() => undefined);
                  }, 20);
                }
              }}
              onCloseSession={(id: string) => {
                setTerminalSessions((prev) => {
                  if (prev.length <= 1) return prev;
                  const next = prev.filter((s) => s.id !== id);
                  if (activeSessionId === id) {
                    setActiveSessionId(next[0]?.id ?? 'term-1');
                  }
                  return next;
                });
              }}
              onClearTerminal={() => {
                setTerminalSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSessionId ? { ...s, entries: [] } : s
                  )
                );
              }}
              onRunCommand={handleRunTerminalCommand}
              onAppendLocalEntry={(entry: Omit<TerminalEntry, 'id'>) => {
                setTerminalSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSessionId
                      ? {
                          ...s,
                          entries: [...s.entries, { id: `${Date.now()}`, ...entry }],
                        }
                      : s
                  )
                );
              }}
              outputLogs={outputLogs}
              runtimes={runtimes}
              workspacePaths={allWorkspacePaths}
              statusMsg={statusMsg}
              maximized={bottomMaximized}
              onToggleMaximize={() => setBottomMaximized((v) => !v)}
              onClosePanel={() => setShowBottomPanel(false)}
            />
          ) : null}
        </div>

        {/* Right Side: Dedicated AI Agent */}
        {showAIAgent ? (
          <AIAgentSidebar
            aiBudget={aiBudget}
            activeFilePath={activeTab?.path ?? null}
            activeFileLanguage={activeTab?.language ?? null}
            isReadOnly={isReadOnly}
            sending={aiSending}
            proposals={proposals}
            onClose={() => setShowAIAgent(false)}
            onSendPrompt={handleSendAIPrompt}
            onProposePatch={handleProposePatch}
            onPatchDecision={handlePatchDecision}
          />
        ) : null}
      </div>

      {/* Authentic VS Code Blue Status Bar (#007acc) */}
      <footer className="flex h-6 shrink-0 items-center justify-between bg-[#007acc] px-3 text-[11px] text-white">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1 font-medium">
            <GitBranch className="h-3 w-3" /> {gitInfo?.branch ?? 'main'}
          </span>
          <span>⊗ 0 ⚠ 0</span>
          <span className="hidden sm:inline">{statusMsg}</span>
        </div>
        <div className="flex items-center gap-4">
          <span>
            Ln {cursorPos.line}, Col {cursorPos.column}
          </span>
          <span className="hidden sm:inline">Spaces: 2</span>
          <span className="hidden sm:inline">UTF-8</span>
          <span className="hidden sm:inline">LF</span>
          <span className="uppercase">{activeTab?.language ?? 'plaintext'}</span>
        </div>
      </footer>

      <ConfirmDialog
        open={Boolean(pendingTemplate)}
        title="Switch Workspace Runtime Template?"
        description={`Switch this workspace to "${
          TEMPLATE_OPTIONS.find((t) => t.value === pendingTemplate)?.label ?? pendingTemplate
        }"? Starter files for the new runtime will replace the current template files.`}
        confirmLabel="Switch Runtime"
        variant="primary"
        loading={switchingTemplate}
        onConfirm={() => void confirmSwitchTemplate()}
        onCancel={() => setPendingTemplate(null)}
      />
    </div>
  );
}
