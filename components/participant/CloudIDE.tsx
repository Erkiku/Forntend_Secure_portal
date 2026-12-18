'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import MonacoEditor from '@monaco-editor/react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  ChevronRight,
  Columns2,
  Command,
  Database,
  Download,
  FileCode2,
  GitBranch,
  Lock,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  RefreshCw,
  Save,
  Search,
  Settings,
  SplitSquareHorizontal,
  Square,
  User,
  X,
} from 'lucide-react';
import { ServerCountdown, apiFetch, downloadApiFile } from '@/components/shared';
import { Badge, ConfirmDialog } from '@/components/ui';
import { AIAgentSidebar } from './ide/AIAgentSidebar';
import {
  CommandCenterModal,
  DEFAULT_IDE_SETTINGS,
  IdeSettingsModal,
  type IdeEditorSettings,
  type PaletteCommand,
} from './ide/CommandCenterModal';
import { ExplorerSidebar, type TimelineEntry } from './ide/ExplorerSidebar';
import { FileTypeBadge, extractOutlineSymbols } from './ide/file-icons';
import {
  TerminalPanel,
  type BottomTab,
  type OutputRunEntry,
  type ProblemMarker,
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
  const [splitPath, setSplitPath] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });
  const [saving, setSaving] = useState(false);
  const initialPrefetchDoneRef = useRef(false);

  // RSCode Command Center, Settings, Problems, History & Timeline
  const [commandCenterMode, setCommandCenterMode] = useState<'files' | 'commands' | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [ideSettings, setIdeSettings] = useState<IdeEditorSettings>(DEFAULT_IDE_SETTINGS);
  const [problemsByFile, setProblemsByFile] = useState<Record<string, ProblemMarker[]>>({});
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [navIndex, setNavIndex] = useState(-1);
  const [timelineEntries, setTimelineEntries] = useState<TimelineEntry[]>([]);

  // Search & Replace state
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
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

  const splitTab = useMemo(
    () => (splitPath ? openTabs.find((t) => t.path === splitPath) ?? null : null),
    [openTabs, splitPath]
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

  const allProblems = useMemo(
    () => Object.values(problemsByFile).flat(),
    [problemsByFile]
  );
  const errorCount = useMemo(
    () => allProblems.filter((p) => p.severity === 'error').length,
    [allProblems]
  );
  const warningCount = useMemo(
    () => allProblems.filter((p) => p.severity === 'warning').length,
    [allProblems]
  );

  const isReadOnly = workspace.is_read_only || workspace.status !== 'running';

  const pushTimeline = useCallback((label: string, detail: string) => {
    const now = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setTimelineEntries((prev) => [
      { id: `${Date.now()}-${Math.random()}`, label, detail, timestamp: now },
      ...prev.slice(0, 29),
    ]);
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('rscode_ide_settings');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<IdeEditorSettings>;
        setIdeSettings({ ...DEFAULT_IDE_SETTINGS, ...parsed });
      }
    } catch {
      // ignore invalid storage
    }
  }, []);

  const updateIdeSettings = useCallback((next: IdeEditorSettings) => {
    setIdeSettings(next);
    try {
      window.localStorage.setItem('rscode_ide_settings', JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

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

  const recordHistoryVisit = useCallback((filePath: string) => {
    setNavHistory((prev) => {
      if (prev[navIndex] === filePath) return prev;
      const truncated = prev.slice(0, navIndex + 1);
      const next = [...truncated, filePath].slice(-30);
      setNavIndex(next.length - 1);
      return next;
    });
  }, [navIndex]);

  const openFile = useCallback(
    async (filePath: string, options?: { skipHistory?: boolean }) => {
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
        if (!options?.skipHistory) recordHistoryVisit(cached.path);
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
        if (!options?.skipHistory) recordHistoryVisit(res.file.path);
        setBannerError(null);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : 'Unable to open file.');
      }
    },
    [recordHistoryVisit]
  );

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
      pushTimeline('Saved file', res.file.path);
      setBannerError(null);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to save file.');
      setStatusMsg('Save failed');
    } finally {
      setSaving(false);
    }
  }, [activeTab, isReadOnly, pushTimeline]);

  // Auto-save when enabled in RSCode Settings
  useEffect(() => {
    if (!ideSettings.autoSave || !activeTab || isReadOnly || saving) return;
    if (activeTab.content === activeTab.savedContent) return;
    const handle = setTimeout(() => {
      void saveActiveFile();
    }, 1500);
    return () => clearTimeout(handle);
  }, [ideSettings.autoSave, activeTab, isReadOnly, saving, saveActiveFile]);

  // RSCode / VS Code global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveActiveFile();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setCommandCenterMode('commands');
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setCommandCenterMode('files');
      } else if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setShowSidebar((v) => !v);
      } else if (mod && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setShowBottomPanel((v) => !v);
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setShowSettings(true);
      } else if (e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        updateIdeSettings({
          ...ideSettings,
          wordWrap: ideSettings.wordWrap === 'on' ? 'off' : 'on',
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveActiveFile, ideSettings, updateIdeSettings]);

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
      pushTimeline(`Created ${type}`, res.entry.path);
      if (res.entry.type === 'file') {
        await openFile(res.entry.path);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Create failed.');
    }
  }

  async function handleRenameEntry(oldPath: string, newPath: string) {
    if (isReadOnly) return;
    try {
      const res = await apiFetch<{
        renamed: { old_path: string; new_path: string };
        files: WorkspaceFileNode[];
      }>('/api/workspaces/files', {
        method: 'PATCH',
        body: JSON.stringify({ old_path: oldPath, new_path: newPath }),
      });
      setFiles(res.files);
      const cached = fileCacheRef.current.get(oldPath);
      if (cached) {
        fileCacheRef.current.delete(oldPath);
        fileCacheRef.current.set(res.renamed.new_path, {
          ...cached,
          path: res.renamed.new_path,
        });
      }
      setOpenTabs((prev) =>
        prev.map((t) =>
          t.path === oldPath ? { ...t, path: res.renamed.new_path } : t
        )
      );
      if (activePath === oldPath) setActivePath(res.renamed.new_path);
      if (splitPath === oldPath) setSplitPath(res.renamed.new_path);
      pushTimeline('Renamed entry', `${oldPath} → ${res.renamed.new_path}`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Rename failed.');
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
      if (splitPath === targetPath) setSplitPath(null);
      setOpenTabs((prev) => {
        const next = prev.filter((t) => t.path !== targetPath);
        if (activePath === targetPath) {
          setActivePath(next[0]?.path ?? null);
        }
        return next;
      });
      pushTimeline('Deleted entry', targetPath);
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

  function handleReplaceInOpenTabs() {
    if (!searchQuery || isReadOnly) return;
    let totalReplaced = 0;
    setOpenTabs((prev) =>
      prev.map((tab) => {
        if (!tab.content.includes(searchQuery)) return tab;
        const count = tab.content.split(searchQuery).length - 1;
        totalReplaced += count;
        return {
          ...tab,
          content: tab.content.split(searchQuery).join(replaceQuery),
        };
      })
    );
    setStatusMsg(
      totalReplaced > 0
        ? `Replaced ${totalReplaced} occurrence(s) across open tabs`
        : 'No matching text in open tabs'
    );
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

  function handleNavigateHistory(delta: -1 | 1) {
    const nextIdx = navIndex + delta;
    if (nextIdx < 0 || nextIdx >= navHistory.length) return;
    const targetPath = navHistory[nextIdx];
    if (!targetPath) return;
    setNavIndex(nextIdx);
    void openFile(targetPath, { skipHistory: true });
  }

  const paletteCommands: PaletteCommand[] = useMemo(
    () => [
      {
        id: 'file.save',
        category: 'File',
        label: 'Save Active File',
        shortcut: 'Ctrl+S',
        action: () => void saveActiveFile(),
      },
      {
        id: 'file.zip',
        category: 'File',
        label: 'Export Workspace as ZIP',
        action: () =>
          void downloadApiFile('/api/workspaces/export-zip', 'workspace-project.zip').catch(
            (err) => setBannerError(err instanceof Error ? err.message : 'ZIP export failed.')
          ),
      },
      {
        id: 'run.active',
        category: 'Run',
        label: 'Execute Active File',
        action: () => void handleRunActiveFile(),
      },
      {
        id: 'view.sidebar',
        category: 'View',
        label: 'Toggle Primary Side Bar',
        shortcut: 'Ctrl+B',
        action: () => setShowSidebar((v) => !v),
      },
      {
        id: 'view.panel',
        category: 'View',
        label: 'Toggle Bottom Panel',
        shortcut: 'Ctrl+J',
        action: () => setShowBottomPanel((v) => !v),
      },
      {
        id: 'view.terminal',
        category: 'Terminal',
        label: 'Focus Integrated Terminal',
        action: () => {
          setShowBottomPanel(true);
          setBottomTab('terminal');
        },
      },
      {
        id: 'view.problems',
        category: 'View',
        label: 'Focus Problems Diagnostics',
        action: () => {
          setShowBottomPanel(true);
          setBottomTab('problems');
        },
      },
      {
        id: 'view.split',
        category: 'View',
        label: splitPath ? 'Close Split Editor' : 'Split Editor Right',
        action: () => setSplitPath((prev) => (prev ? null : activeTab?.path ?? null)),
      },
      {
        id: 'view.preview',
        category: 'View',
        label: 'Toggle Live Web Preview',
        action: () => setShowPreview((v) => !v),
      },
      {
        id: 'view.ai',
        category: 'View',
        label: 'Toggle Right-Side AI Agent',
        action: () => setShowAIAgent((v) => !v),
      },
      {
        id: 'editor.wordWrap',
        category: 'Editor',
        label: 'Toggle Word Wrap',
        shortcut: 'Alt+Z',
        action: () =>
          updateIdeSettings({
            ...ideSettings,
            wordWrap: ideSettings.wordWrap === 'on' ? 'off' : 'on',
          }),
      },
      {
        id: 'editor.minimap',
        category: 'Editor',
        label: 'Toggle Minimap',
        action: () =>
          updateIdeSettings({ ...ideSettings, minimap: !ideSettings.minimap }),
      },
      {
        id: 'preferences.settings',
        category: 'Preferences',
        label: 'Open Workbench Settings',
        shortcut: 'Ctrl+,',
        action: () => setShowSettings(true),
      },
      {
        id: 'git.refresh',
        category: 'Git',
        label: 'Refresh Source Control Status',
        action: () => {
          setActivityTab('git');
          setShowSidebar(true);
          void loadSidePanelData('git');
        },
      },
    ],
    [
      saveActiveFile,
      splitPath,
      activeTab,
      ideSettings,
      updateIdeSettings,
      loadSidePanelData,
    ]
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#181818] text-[#cccccc]">
      {/* Authentic RSCode Dark Modern Title Bar + Command Center */}
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-[#2b2b2b] bg-[#181818] px-3 text-[12px]">
        <div className="flex items-center gap-2">
          <Link
            href="/participant/workspace"
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#cccccc] hover:bg-[#2a2d2e] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Launcher</span>
          </Link>

          {/* RSCode Navigation History Arrows (Go Back / Forward) */}
          <div className="flex items-center gap-0.5 text-[#858585]">
            <button
              type="button"
              disabled={navIndex <= 0}
              onClick={() => handleNavigateHistory(-1)}
              title="Go Back"
              className="rounded p-1 hover:bg-[#2a2d2e] hover:text-white disabled:opacity-35"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={navIndex < 0 || navIndex >= navHistory.length - 1}
              onClick={() => handleNavigateHistory(1)}
              title="Go Forward"
              className="rounded p-1 hover:bg-[#2a2d2e] hover:text-white disabled:opacity-35"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden items-center gap-1 text-[11px] text-[#cccccc] lg:flex">
            <button
              type="button"
              onClick={() => void saveActiveFile()}
              className="rounded px-1.5 py-0.5 hover:bg-[#2a2d2e]"
            >
              File
            </button>
            <button
              type="button"
              onClick={() => setShowSidebar((v) => !v)}
              className="rounded px-1.5 py-0.5 hover:bg-[#2a2d2e]"
            >
              View
            </button>
            <button
              type="button"
              onClick={() => void handleRunActiveFile()}
              className="rounded px-1.5 py-0.5 hover:bg-[#2a2d2e]"
            >
              Run
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBottomPanel(true);
                setBottomTab('terminal');
              }}
              className="rounded px-1.5 py-0.5 hover:bg-[#2a2d2e]"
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
            className="rounded border border-[#3c3c3c] bg-[#222222] px-2 py-0.5 text-[11px] text-[#7dd3fc] focus:outline-none disabled:opacity-50"
          >
            {TEMPLATE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Center RSCode Command Center Search Pill (Ctrl+P / Ctrl+Shift+P) */}
        <div className="hidden max-w-md flex-1 items-center justify-center gap-1 px-3 md:flex">
          <button
            type="button"
            onClick={() => setCommandCenterMode('files')}
            title="Quick Open File (Ctrl+P)"
            className="flex h-6 w-full max-w-sm items-center justify-center gap-2 rounded-md border border-[#3c3c3c] bg-[#222222] px-3 text-[11px] text-[#9d9d9d] transition hover:border-[#4c4c4c] hover:bg-[#2a2a2a] hover:text-[#cccccc]"
          >
            <Search className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {activeTab ? `${activeTab.path} — ` : ''}
              {workspace.storage_id} (Ctrl+P)
            </span>
          </button>
          <button
            type="button"
            onClick={() => setCommandCenterMode('commands')}
            title="Command Palette (Ctrl+Shift+P)"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#3c3c3c] bg-[#222222] text-[#9d9d9d] hover:bg-[#2a2a2a] hover:text-white"
          >
            <Command className="h-3 w-3" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {timer?.stage_number ? (
            <div className="hidden scale-90 xl:block">
              <ServerCountdown timer={timer} />
            </div>
          ) : null}

          {/* RSCode Top-Right Layout Controls (Primary Sidebar, Panel, Secondary AI Agent, Settings) */}
          <div className="hidden items-center gap-0.5 border-r border-[#2b2b2b] pr-1.5 sm:flex">
            <button
              type="button"
              onClick={() => setShowSidebar((v) => !v)}
              title="Toggle Primary Side Bar (Ctrl+B)"
              className={`rounded p-1 hover:bg-[#2a2d2e] ${
                showSidebar ? 'text-white' : 'text-[#858585]'
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowBottomPanel((v) => !v)}
              title="Toggle Panel (Ctrl+J)"
              className={`rounded p-1 hover:bg-[#2a2d2e] ${
                showBottomPanel ? 'text-white' : 'text-[#858585]'
              }`}
            >
              <PanelBottom className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowAIAgent((v) => !v)}
              title="Toggle AI Agent Secondary Bar"
              className={`rounded p-1 hover:bg-[#2a2d2e] ${
                showAIAgent ? 'text-[#4fc1ff]' : 'text-[#858585]'
              }`}
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              title="Workbench Settings (Ctrl+,)"
              className="rounded p-1 text-[#858585] hover:bg-[#2a2d2e] hover:text-white"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              void downloadApiFile('/api/workspaces/export-zip', 'workspace-project.zip').catch(
                (err) =>
                  setBannerError(err instanceof Error ? err.message : 'ZIP export failed.')
              );
            }}
            className="inline-flex items-center gap-1 rounded border border-[#3c3c3c] bg-[#222222] px-2 py-0.5 text-[11px] hover:bg-[#2a2d2e]"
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
        {/* Authentic RSCode Dark Modern Activity Bar (#181818) */}
        <div className="flex w-12 shrink-0 flex-col items-center justify-between border-r border-[#2b2b2b] bg-[#181818] py-2">
          <div className="flex w-full flex-col items-center gap-1">
            {(
              [
                { id: 'explorer', icon: FileCode2, label: 'Explorer (Files)' },
                { id: 'search', icon: Search, label: 'Search & Replace' },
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
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] bg-[#0078d4]" />
                  ) : null}
                  <Icon className="h-5 w-5" />
                  {item.id === 'git' && (gitInfo?.changes.length ?? 0) > 0 ? (
                    <span className="absolute right-2 bottom-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#0078d4] px-1 text-[9px] font-bold text-white">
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
              title="RSCode Settings (Ctrl+,)"
              onClick={() => setShowSettings(true)}
              className="hover:text-white"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Left Sidebar (#181818) */}
        {showSidebar ? (
          <aside className="w-60 shrink-0 overflow-hidden border-r border-[#2b2b2b] bg-[#181818]">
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
                timelineEntries={timelineEntries}
                isReadOnly={isReadOnly}
                onOpenFile={(p) => void openFile(p)}
                onCloseTab={(p) => {
                  if (splitPath === p) setSplitPath(null);
                  setOpenTabs((prev) => {
                    const next = prev.filter((t) => t.path !== p);
                    if (activePath === p) {
                      setActivePath(next[0]?.path ?? null);
                    }
                    return next;
                  });
                }}
                onCreateEntry={handleCreateEntry}
                onRenameEntry={handleRenameEntry}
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
                  Search &amp; Replace
                </p>
                <form onSubmit={handleSearch} className="space-y-1.5">
                  <div className="flex gap-1">
                    <input
                      type="text"
                      placeholder="Search in workspace..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="flex-1 rounded border border-[#3c3c3c] bg-[#1f1f1f] px-2 py-1 text-xs text-white focus:border-[#0078d4] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded bg-[#0078d4] px-2 py-1 text-xs text-white hover:bg-[#1a8ae0]"
                    >
                      Find
                    </button>
                  </div>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      placeholder="Replace in open tabs..."
                      value={replaceQuery}
                      onChange={(e) => setReplaceQuery(e.target.value)}
                      className="flex-1 rounded border border-[#3c3c3c] bg-[#1f1f1f] px-2 py-1 text-xs text-white focus:border-[#0078d4] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!searchQuery || isReadOnly}
                      onClick={handleReplaceInOpenTabs}
                      className="rounded border border-[#3c3c3c] bg-[#252526] px-2 py-1 text-xs text-[#cccccc] hover:bg-[#2a2d2e] disabled:opacity-40"
                    >
                      Replace
                    </button>
                  </div>
                </form>
                <div className="space-y-1 overflow-y-auto max-h-96">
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
          {/* RSCode Dark Modern Editor Tabs + Top-Right Action Icons */}
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#2b2b2b] bg-[#181818]">
            <div className="flex h-full items-center overflow-x-auto">
              {openTabs.map((tab) => {
                const dirty = tab.content !== tab.savedContent;
                const isActive = tab.path === activePath;
                return (
                  <div
                    key={tab.path}
                    onClick={() => setActivePath(tab.path)}
                    className={`group relative flex h-full cursor-pointer items-center gap-2 border-r border-[#2b2b2b] px-3 text-[12px] ${
                      isActive
                        ? 'border-t-2 border-t-[#0078d4] bg-[#1f1f1f] text-white'
                        : 'bg-[#181818] text-[#9d9d9d] hover:bg-[#1f1f1f]/70'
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
                        if (splitPath === tab.path) setSplitPath(null);
                        setOpenTabs((prev) => {
                          const next = prev.filter((t) => t.path !== tab.path);
                          if (isActive) {
                            setActivePath(next[0]?.path ?? null);
                          }
                          return next;
                        });
                      }}
                      className="rounded p-0.5 opacity-70 hover:bg-[#3c3c3c] hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Editor Top-Right Controls */}
            <div className="flex items-center gap-1 px-2 text-[#cccccc]">
              <button
                type="button"
                title="Run Active File"
                disabled={!activeTab || isReadOnly || runningCmd}
                onClick={() => void handleRunActiveFile()}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-emerald-400 hover:bg-[#2a2d2e] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Run
              </button>
              <button
                type="button"
                title="Split Editor Right"
                disabled={!activeTab}
                onClick={() =>
                  setSplitPath((prev) => (prev ? null : activeTab?.path ?? null))
                }
                className={`rounded p-1.5 hover:bg-[#2a2d2e] disabled:opacity-40 ${
                  splitPath ? 'text-[#4fc1ff]' : ''
                }`}
              >
                <SplitSquareHorizontal className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Save (Ctrl+S)"
                disabled={!activeTab || isReadOnly || saving}
                onClick={() => void saveActiveFile()}
                className="rounded p-1.5 hover:bg-[#2a2d2e] disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Toggle Live Preview Split"
                onClick={() => setShowPreview((v) => !v)}
                className={`rounded p-1.5 hover:bg-[#2a2d2e] ${
                  showPreview ? 'text-[#4fc1ff]' : ''
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Toggle Terminal Panel"
                onClick={() => setShowBottomPanel((v) => !v)}
                className={`rounded p-1.5 hover:bg-[#2a2d2e] ${
                  showBottomPanel ? 'text-[#4fc1ff]' : ''
                }`}
              >
                <PanelBottom className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Toggle Right-Side AI Agent"
                onClick={() => setShowAIAgent((v) => !v)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium hover:bg-[#2a2d2e] ${
                  showAIAgent ? 'bg-[#0078d4] text-white' : 'text-[#cccccc]'
                }`}
              >
                <Bot className="h-3.5 w-3.5" />
                AI Agent
              </button>
            </div>
          </div>

          {/* Breadcrumbs Bar */}
          {activeTab ? (
            <div className="flex h-6 shrink-0 items-center gap-1 border-b border-[#2b2b2b] bg-[#1f1f1f] px-3 text-[11px] text-[#858585]">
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

          {/* Monaco Editor (+ Optional Split Editor Group + Instant Live Preview) */}
          <div className="flex flex-1 min-h-0">
            <div className="flex-1 min-w-0 bg-[#1f1f1f]">
              {activeTab ? (
                <MonacoEditor
                  height="100%"
                  theme="rscode-dark-modern"
                  language={activeTab.language}
                  value={activeTab.content}
                  beforeMount={(monaco) => {
                    monaco.editor.defineTheme('rscode-dark-modern', {
                      base: 'vs-dark',
                      inherit: true,
                      rules: [],
                      colors: {
                        'editor.background': '#1f1f1f',
                        'editorGutter.background': '#1f1f1f',
                        'editorLineHighlightBackground': '#2a2d2e44',
                        'editor.selectionBackground': '#264f78',
                        'editorWidget.background': '#252526',
                        'editorWidget.border': '#3c3c3c',
                      },
                    });
                  }}
                  loading={
                    <div className="flex h-full items-center justify-center bg-[#1f1f1f] text-xs text-[#858585]">
                      Initializing RSCode Editor...
                    </div>
                  }
                  options={{
                    readOnly: isReadOnly,
                    minimap: { enabled: ideSettings.minimap },
                    fontSize: ideSettings.fontSize,
                    tabSize: ideSettings.tabSize,
                    wordWrap: ideSettings.wordWrap,
                    lineNumbers: ideSettings.lineNumbers,
                    smoothScrolling: true,
                    cursorBlinking: 'smooth',
                    renderLineHighlight: 'all',
                    bracketPairColorization: { enabled: true },
                    automaticLayout: true,
                    scrollBeyondLastLine: false,
                  }}
                  onValidate={(markers) => {
                    const currentPath = activeTab.path;
                    const mapped: ProblemMarker[] = markers.map((m) => ({
                      file: currentPath,
                      message: m.message,
                      severity: m.severity >= 8 ? 'error' : 'warning',
                      startLineNumber: m.startLineNumber,
                      startColumn: m.startColumn,
                    }));
                    setProblemsByFile((prev) => ({
                      ...prev,
                      [currentPath]: mapped,
                    }));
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
                <div className="flex h-full flex-col items-center justify-center gap-3 text-xs text-[#858585]">
                  <p>Select a file from Explorer or press Ctrl+P to Quick Open.</p>
                  <button
                    type="button"
                    onClick={() => setCommandCenterMode('files')}
                    className="rounded border border-[#3c3c3c] bg-[#222222] px-3 py-1 text-xs text-[#cccccc] hover:bg-[#2a2d2e]"
                  >
                    Quick Open File (Ctrl+P)
                  </button>
                </div>
              )}
            </div>

            {/* RSCode Secondary Split Editor Pane */}
            {splitTab ? (
              <div className="flex w-[44%] flex-col border-l border-[#2b2b2b] bg-[#1f1f1f]">
                <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#2b2b2b] bg-[#181818] px-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <FileTypeBadge name={splitTab.path} />
                    <select
                      aria-label="Select split file"
                      value={splitTab.path}
                      onChange={(e) => setSplitPath(e.target.value)}
                      className="bg-transparent text-[#cccccc] focus:outline-none"
                    >
                      {openTabs.map((t) => (
                        <option key={t.path} value={t.path} className="bg-[#181818]">
                          {t.path}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSplitPath(null)}
                    title="Close Split Editor"
                    className="rounded p-0.5 text-[#858585] hover:bg-[#2a2d2e] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex-1 min-h-0">
                  <MonacoEditor
                    height="100%"
                    theme="rscode-dark-modern"
                    language={splitTab.language}
                    value={splitTab.content}
                    options={{
                      readOnly: isReadOnly,
                      minimap: { enabled: false },
                      fontSize: ideSettings.fontSize,
                      tabSize: ideSettings.tabSize,
                      wordWrap: ideSettings.wordWrap,
                      lineNumbers: ideSettings.lineNumbers,
                      automaticLayout: true,
                      scrollBeyondLastLine: false,
                    }}
                    onChange={(value) => {
                      const nextVal = value ?? '';
                      setOpenTabs((prev) =>
                        prev.map((t) =>
                          t.path === splitTab.path ? { ...t, content: nextVal } : t
                        )
                      );
                    }}
                  />
                </div>
              </div>
            ) : null}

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
              problems={allProblems}
              onOpenProblem={(p) => {
                void openFile(p.file).then(() => {
                  setTimeout(() => {
                    editorRef.current?.revealLineInCenter(p.startLineNumber);
                    editorRef.current?.setPosition({
                      lineNumber: p.startLineNumber,
                      column: p.startColumn,
                    });
                    editorRef.current?.focus();
                  }, 50);
                });
              }}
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

      {/* Authentic RSCode Dark Modern Status Bar (#181818) */}
      <footer className="flex h-6 shrink-0 items-center justify-between border-t border-[#2b2b2b] bg-[#181818] px-3 text-[11px] text-[#cccccc]">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              setActivityTab('git');
              setShowSidebar(true);
            }}
            className="inline-flex items-center gap-1 font-medium hover:text-white"
          >
            <GitBranch className="h-3 w-3 text-[#4fc1ff]" /> {gitInfo?.branch ?? 'main'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowBottomPanel(true);
              setBottomTab('problems');
            }}
            className="inline-flex items-center gap-1.5 hover:text-white"
            title="Show Problems"
          >
            <span className={errorCount > 0 ? 'text-[#f14c4c]' : ''}>
              ⊗ {errorCount}
            </span>
            <span className={warningCount > 0 ? 'text-[#cca700]' : ''}>
              ⚠ {warningCount}
            </span>
          </button>
          <span className="hidden text-[#858585] sm:inline">{statusMsg}</span>
        </div>
        <div className="flex items-center gap-4">
          <span>
            Ln {cursorPos.line}, Col {cursorPos.column}
          </span>
          <button
            type="button"
            onClick={() =>
              updateIdeSettings({
                ...ideSettings,
                tabSize: ideSettings.tabSize === 2 ? 4 : 2,
              })
            }
            className="hidden hover:text-white sm:inline"
            title="Click to toggle Tab Size"
          >
            Spaces: {ideSettings.tabSize}
          </button>
          <span className="hidden sm:inline">UTF-8</span>
          <span className="hidden sm:inline">LF</span>
          <span className="uppercase">{activeTab?.language ?? 'plaintext'}</span>
        </div>
      </footer>

      <CommandCenterModal
        open={commandCenterMode !== null}
        initialMode={commandCenterMode ?? 'files'}
        files={allWorkspacePaths}
        commands={paletteCommands}
        onSelectFile={(p) => void openFile(p)}
        onClose={() => setCommandCenterMode(null)}
      />

      <IdeSettingsModal
        open={showSettings}
        settings={ideSettings}
        onChange={updateIdeSettings}
        onReset={() => updateIdeSettings(DEFAULT_IDE_SETTINGS)}
        onClose={() => setShowSettings(false)}
      />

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
