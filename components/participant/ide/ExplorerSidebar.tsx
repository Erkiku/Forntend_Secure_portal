'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FilePlus,
  FolderPlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  FileTypeBadge,
  FolderToggleIcon,
  type OutlineSymbol,
} from './file-icons';
import type { WorkspaceFileNode } from '@/types';

export interface ExplorerTabItem {
  path: string;
  dirty: boolean;
}

export interface TimelineEntry {
  id: string;
  label: string;
  detail: string;
  timestamp: string;
}

export function ExplorerSidebar({
  workspaceLabel,
  files,
  openTabs,
  activePath,
  dirtyPaths,
  outlineSymbols,
  timelineEntries,
  isReadOnly,
  onOpenFile,
  onCloseTab,
  onCreateEntry,
  onRenameEntry,
  onDeleteEntry,
  onJumpToLine,
}: {
  workspaceLabel: string;
  files: WorkspaceFileNode[];
  openTabs: ExplorerTabItem[];
  activePath: string | null;
  dirtyPaths: Set<string>;
  outlineSymbols: OutlineSymbol[];
  timelineEntries: TimelineEntry[];
  isReadOnly: boolean;
  onOpenFile: (path: string) => void;
  onCloseTab: (path: string) => void;
  onCreateEntry: (path: string, type: 'file' | 'directory') => Promise<void>;
  onRenameEntry: (oldPath: string, newPath: string) => Promise<void>;
  onDeleteEntry: (path: string) => Promise<void>;
  onJumpToLine: (line: number) => void;
}) {
  const [openEditorsExpanded, setOpenEditorsExpanded] = useState(true);
  const [treeExpanded, setTreeExpanded] = useState(true);
  const [outlineExpanded, setOutlineExpanded] = useState(false);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [creatingType, setCreatingType] = useState<'file' | 'directory' | null>(null);
  const [newEntryPath, setNewEntryPath] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!creatingType || !newEntryPath.trim()) return;
    await onCreateEntry(newEntryPath.trim(), creatingType);
    setCreatingType(null);
    setNewEntryPath('');
  }

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renamingPath || !renameValue.trim() || renameValue.trim() === renamingPath) {
      setRenamingPath(null);
      return;
    }
    await onRenameEntry(renamingPath, renameValue.trim());
    setRenamingPath(null);
    setRenameValue('');
  }

  function toggleDir(dirPath: string) {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  }

  function renderNodes(nodes: WorkspaceFileNode[], depth = 0) {
    return nodes.map((node) => {
      if (renamingPath === node.path) {
        return (
          <form
            key={`rename-${node.path}`}
            onSubmit={submitRename}
            className="px-2 py-1"
            style={{ paddingLeft: `${depth * 12 + 16}px` }}
          >
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={() => setRenamingPath(null)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setRenamingPath(null);
              }}
              className="w-full rounded border border-[#0078d4] bg-[#1f1f1f] px-1.5 py-0.5 text-[12px] text-white focus:outline-none"
            />
          </form>
        );
      }

      if (node.type === 'directory') {
        const isOpen = !collapsedDirs.has(node.path);
        return (
          <div key={node.path}>
            <div
              onClick={() => toggleDir(node.path)}
              className="group flex cursor-pointer items-center justify-between py-[3px] pr-2 text-[12px] text-[#cccccc] hover:bg-[#2a2d2e]"
              style={{ paddingLeft: `${depth * 12 + 10}px` }}
            >
              <span className="flex items-center gap-1.5 truncate">
                <FolderToggleIcon open={isOpen} />
                <span className="truncate">{node.name}</span>
              </span>
              {!isReadOnly ? (
                <span className="hidden items-center gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingPath(node.path);
                      setRenameValue(node.path);
                    }}
                    className="rounded p-0.5 text-[#858585] hover:text-white"
                    title="Rename folder"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteEntry(node.path);
                    }}
                    className="rounded p-0.5 text-[#858585] hover:text-rose-400"
                    title="Delete folder"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ) : null}
            </div>
            {isOpen && node.children ? renderNodes(node.children, depth + 1) : null}
          </div>
        );
      }

      const isActive = activePath === node.path;
      const isDirty = dirtyPaths.has(node.path);

      return (
        <div
          key={node.path}
          onClick={() => onOpenFile(node.path)}
          className={`group flex cursor-pointer items-center justify-between py-[3px] pr-2 text-[12px] ${
            isActive
              ? 'bg-[#37373d] text-white'
              : 'text-[#cccccc] hover:bg-[#2a2d2e]'
          }`}
          style={{ paddingLeft: `${depth * 12 + 22}px` }}
        >
          <span className="flex items-center gap-1.5 truncate">
            <FileTypeBadge name={node.name} />
            <span className={`truncate ${isDirty ? 'text-amber-200' : ''}`}>
              {node.name}
            </span>
          </span>

          <span className="flex items-center gap-1">
            {isDirty ? (
              <span className="text-[10px] font-bold text-amber-400" title="Modified">
                M
              </span>
            ) : null}
            {!isReadOnly ? (
              <span className="hidden items-center gap-0.5 group-hover:flex">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenamingPath(node.path);
                    setRenameValue(node.path);
                  }}
                  className="rounded p-0.5 text-[#858585] hover:text-white"
                  title="Rename file"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDeleteEntry(node.path);
                  }}
                  className="rounded p-0.5 text-[#858585] hover:text-rose-400"
                  title="Delete file"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ) : null}
          </span>
        </div>
      );
    });
  }

  return (
    <div className="flex h-full flex-col select-none bg-[#181818] text-[#cccccc]">
      <div className="flex items-center justify-between px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#bbbbbb]">
        <span>Explorer</span>
      </div>

      {/* OPEN EDITORS */}
      <div className="border-t border-[#2b2b2b]">
        <button
          type="button"
          onClick={() => setOpenEditorsExpanded((v) => !v)}
          className="flex w-full items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[#cccccc] hover:bg-[#2a2d2e]"
        >
          {openEditorsExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          <span>Open Editors</span>
          <span className="ml-auto rounded-full bg-[#2a2a2a] px-1.5 text-[10px] text-[#cccccc]">
            {openTabs.length}
          </span>
        </button>

        {openEditorsExpanded ? (
          <div className="pb-1">
            {openTabs.map((t) => (
              <div
                key={t.path}
                onClick={() => onOpenFile(t.path)}
                className={`group flex cursor-pointer items-center justify-between px-3 py-[3px] text-[12px] ${
                  activePath === t.path
                    ? 'bg-[#37373d] text-white'
                    : 'text-[#cccccc] hover:bg-[#2a2d2e]'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(t.path);
                    }}
                    className="rounded p-0.5 text-[#858585] opacity-70 hover:bg-[#464647] hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                  <FileTypeBadge name={t.path} />
                  <span className="truncate">{t.path}</span>
                </span>
                {t.dirty ? (
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* WORKSPACE FILE TREE */}
      <div className="flex flex-1 flex-col overflow-hidden border-t border-[#2b2b2b]">
        <div className="flex items-center justify-between px-2 py-1 hover:bg-[#2a2d2e]">
          <button
            type="button"
            onClick={() => setTreeExpanded((v) => !v)}
            className="flex flex-1 items-center gap-1 text-left text-[11px] font-bold uppercase tracking-wide text-[#cccccc]"
          >
            {treeExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            <span className="truncate">{workspaceLabel}</span>
          </button>

          {!isReadOnly ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="New File"
                onClick={() => {
                  setTreeExpanded(true);
                  setCreatingType('file');
                }}
                className="rounded p-1 text-[#cccccc] hover:bg-[#3c3c3c]"
              >
                <FilePlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="New Folder"
                onClick={() => {
                  setTreeExpanded(true);
                  setCreatingType('directory');
                }}
                className="rounded p-1 text-[#cccccc] hover:bg-[#3c3c3c]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        {creatingType ? (
          <form onSubmit={submitCreate} className="space-y-1.5 bg-[#1f1f1f] px-2.5 py-2">
            <input
              type="text"
              autoFocus
              value={newEntryPath}
              onChange={(e) => setNewEntryPath(e.target.value)}
              placeholder={creatingType === 'file' ? 'src/app.ts' : 'src/utils'}
              className="w-full rounded border border-[#0078d4] bg-[#181818] px-2 py-1 text-xs text-white focus:outline-none"
            />
            <div className="flex gap-1.5">
              <button
                type="submit"
                className="rounded bg-[#0078d4] px-2 py-0.5 text-[11px] font-medium text-white"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingType(null);
                  setNewEntryPath('');
                }}
                className="rounded bg-[#2a2a2a] px-2 py-0.5 text-[11px] text-[#cccccc]"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        {treeExpanded ? (
          <div className="flex-1 overflow-y-auto py-1">{renderNodes(files)}</div>
        ) : null}
      </div>

      {/* OUTLINE */}
      <div className="border-t border-[#2b2b2b]">
        <button
          type="button"
          onClick={() => setOutlineExpanded((v) => !v)}
          className="flex w-full items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[#cccccc] hover:bg-[#2a2d2e]"
        >
          {outlineExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          <span>Outline</span>
          <span className="ml-auto text-[10px] text-[#858585]">
            {outlineSymbols.length}
          </span>
        </button>

        {outlineExpanded ? (
          <div className="max-h-32 overflow-y-auto pb-1">
            {outlineSymbols.length === 0 ? (
              <p className="px-4 py-1 text-[11px] text-[#858585]">No symbols in file</p>
            ) : (
              outlineSymbols.map((sym, idx) => (
                <button
                  key={`${sym.name}-${sym.line}-${idx}`}
                  type="button"
                  onClick={() => onJumpToLine(sym.line)}
                  className="flex w-full items-center justify-between px-4 py-[2px] text-left text-[11px] text-[#cccccc] hover:bg-[#2a2d2e]"
                >
                  <span className="truncate font-mono">{sym.name}</span>
                  <span className="text-[10px] text-[#858585]">:{sym.line}</span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>

      {/* TIMELINE (RSCode Dark Modern bottom Explorer accordion) */}
      <div className="border-t border-[#2b2b2b]">
        <button
          type="button"
          onClick={() => setTimelineExpanded((v) => !v)}
          className="flex w-full items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[#cccccc] hover:bg-[#2a2d2e]"
        >
          {timelineExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          <span>Timeline</span>
          <span className="ml-auto text-[10px] text-[#858585]">
            {timelineEntries.length}
          </span>
        </button>

        {timelineExpanded ? (
          <div className="max-h-32 overflow-y-auto pb-1">
            {timelineEntries.length === 0 ? (
              <p className="px-4 py-1 text-[11px] text-[#858585]">No local checkpoints yet</p>
            ) : (
              timelineEntries.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start gap-2 px-3 py-1 text-[11px] text-[#cccccc] hover:bg-[#2a2d2e]"
                >
                  <Clock className="mt-0.5 h-3 w-3 shrink-0 text-[#4fc1ff]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{ev.label}</p>
                    <p className="truncate text-[10px] text-[#858585]">
                      {ev.detail} • {ev.timestamp}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
