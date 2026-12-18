'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Search, Settings, X } from 'lucide-react';
import { FileTypeBadge } from './file-icons';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  action: () => void;
}

export interface IdeEditorSettings {
  fontSize: number;
  tabSize: number;
  wordWrap: 'on' | 'off';
  minimap: boolean;
  lineNumbers: 'on' | 'off';
  autoSave: boolean;
}

export const DEFAULT_IDE_SETTINGS: IdeEditorSettings = {
  fontSize: 13,
  tabSize: 2,
  wordWrap: 'off',
  minimap: true,
  lineNumbers: 'on',
  autoSave: false,
};

export function CommandCenterModal({
  open,
  initialMode,
  files,
  commands,
  onSelectFile,
  onClose,
}: {
  open: boolean;
  initialMode: 'files' | 'commands';
  files: string[];
  commands: PaletteCommand[];
  onSelectFile: (filePath: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialMode === 'commands' ? '>' : '');
    setSelectedIndex(0);
    setTimeout(() => inputRef.current?.focus(), 10);
  }, [open, initialMode]);

  const isCommandMode = query.startsWith('>');
  const searchTerm = (isCommandMode ? query.slice(1) : query).trim().toLowerCase();

  const filteredCommands = useMemo(() => {
    if (!isCommandMode) return [];
    if (!searchTerm) return commands;
    return commands.filter((cmd) =>
      `${cmd.category}: ${cmd.label}`.toLowerCase().includes(searchTerm)
    );
  }, [isCommandMode, searchTerm, commands]);

  const filteredFiles = useMemo(() => {
    if (isCommandMode) return [];
    if (!searchTerm) return files.slice(0, 30);
    return files
      .filter((f) => f.toLowerCase().includes(searchTerm))
      .slice(0, 30);
  }, [isCommandMode, searchTerm, files]);

  const itemCount = isCommandMode ? filteredCommands.length : filteredFiles.length;

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  function triggerSelected(idx: number) {
    if (isCommandMode) {
      const cmd = filteredCommands[idx];
      if (!cmd) return;
      onClose();
      cmd.action();
    } else {
      const file = filteredFiles[idx];
      if (!file) return;
      onClose();
      onSelectFile(file);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-11"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-lg border border-[#3c3c3c] bg-[#252526] shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-[#333333] bg-[#1f1f1f] px-3 py-2">
          {isCommandMode ? (
            <Command className="h-4 w-4 shrink-0 text-[#4fc1ff]" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-[#858585]" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown' && itemCount > 0) {
                e.preventDefault();
                setSelectedIndex((prev) => (prev + 1) % itemCount);
              } else if (e.key === 'ArrowUp' && itemCount > 0) {
                e.preventDefault();
                setSelectedIndex((prev) => (prev - 1 + itemCount) % itemCount);
              } else if (e.key === 'Enter' && itemCount > 0) {
                e.preventDefault();
                triggerSelected(selectedIndex);
              }
            }}
            placeholder={
              isCommandMode
                ? 'Type a command to run (e.g. Save, Split, Terminal, Settings)...'
                : 'Search files by name (prefix with > for Command Palette)...'
            }
            className="flex-1 bg-transparent text-[13px] text-[#cccccc] placeholder:text-[#767676] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setQuery(isCommandMode ? '' : '>')}
            className="rounded border border-[#3c3c3c] bg-[#2a2a2a] px-1.5 py-0.5 text-[10px] text-[#9cdcfe] hover:bg-[#37373d]"
          >
            {isCommandMode ? 'Files' : 'Commands (>)'}
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto py-1">
          {itemCount === 0 ? (
            <p className="px-4 py-3 text-xs text-[#858585]">
              No matching {isCommandMode ? 'commands' : 'files'} found.
            </p>
          ) : isCommandMode ? (
            filteredCommands.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => triggerSelected(idx)}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs ${
                  idx === selectedIndex
                    ? 'bg-[#04395e] text-white'
                    : 'text-[#cccccc] hover:bg-[#2a2d2e]'
                }`}
              >
                <span>
                  <span className="text-[#858585]">{cmd.category}: </span>
                  <span className="font-medium">{cmd.label}</span>
                </span>
                {cmd.shortcut ? (
                  <kbd className="rounded border border-[#454545] bg-[#181818] px-1.5 py-0.5 font-mono text-[10px] text-[#cccccc]">
                    {cmd.shortcut}
                  </kbd>
                ) : null}
              </button>
            ))
          ) : (
            filteredFiles.map((filePath, idx) => {
              const parts = filePath.split('/');
              const name = parts[parts.length - 1] ?? filePath;
              const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
              return (
                <button
                  key={filePath}
                  type="button"
                  onClick={() => triggerSelected(idx)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs ${
                    idx === selectedIndex
                      ? 'bg-[#04395e] text-white'
                      : 'text-[#cccccc] hover:bg-[#2a2d2e]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileTypeBadge name={name} />
                    <span className="truncate font-medium">{name}</span>
                  </span>
                  {dir ? (
                    <span className="ml-3 truncate font-mono text-[11px] text-[#858585]">
                      {dir}
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function IdeSettingsModal({
  open,
  settings,
  onChange,
  onReset,
  onClose,
}: {
  open: boolean;
  settings: IdeEditorSettings;
  onChange: (next: IdeEditorSettings) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-lg border border-[#3c3c3c] bg-[#1f1f1f] text-[#cccccc] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#2b2b2b] bg-[#181818] px-4 py-3">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[#4fc1ff]" />
            <h2 className="text-sm font-semibold text-white">
              RSCode Workbench Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#858585] hover:bg-[#2a2d2e] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4 text-xs">
          <div className="flex items-center justify-between border-b border-[#2b2b2b] pb-3">
            <div>
              <p className="font-medium text-white">Editor: Font Size</p>
              <p className="text-[11px] text-[#858585]">Controls code font size in pixels</p>
            </div>
            <select
              value={settings.fontSize}
              onChange={(e) =>
                onChange({ ...settings, fontSize: Number(e.target.value) })
              }
              className="rounded border border-[#3c3c3c] bg-[#181818] px-2.5 py-1 text-white"
            >
              {[12, 13, 14, 15, 16, 18].map((sz) => (
                <option key={sz} value={sz}>
                  {sz}px
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between border-b border-[#2b2b2b] pb-3">
            <div>
              <p className="font-medium text-white">Editor: Tab Size</p>
              <p className="text-[11px] text-[#858585]">Spaces inserted per indentation level</p>
            </div>
            <select
              value={settings.tabSize}
              onChange={(e) =>
                onChange({ ...settings, tabSize: Number(e.target.value) })
              }
              className="rounded border border-[#3c3c3c] bg-[#181818] px-2.5 py-1 text-white"
            >
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
            </select>
          </div>

          <div className="flex items-center justify-between border-b border-[#2b2b2b] pb-3">
            <div>
              <p className="font-medium text-white">Editor: Word Wrap</p>
              <p className="text-[11px] text-[#858585]">Wrap long lines at editor viewport width</p>
            </div>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...settings,
                  wordWrap: settings.wordWrap === 'on' ? 'off' : 'on',
                })
              }
              className={`rounded px-3 py-1 font-medium ${
                settings.wordWrap === 'on'
                  ? 'bg-[#0078d4] text-white'
                  : 'bg-[#2a2a2a] text-[#cccccc]'
              }`}
            >
              {settings.wordWrap === 'on' ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between border-b border-[#2b2b2b] pb-3">
            <div>
              <p className="font-medium text-white">Editor: Minimap</p>
              <p className="text-[11px] text-[#858585]">Show overview minimap on right edge</p>
            </div>
            <button
              type="button"
              onClick={() => onChange({ ...settings, minimap: !settings.minimap })}
              className={`rounded px-3 py-1 font-medium ${
                settings.minimap
                  ? 'bg-[#0078d4] text-white'
                  : 'bg-[#2a2a2a] text-[#cccccc]'
              }`}
            >
              {settings.minimap ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="flex items-center justify-between border-b border-[#2b2b2b] pb-3">
            <div>
              <p className="font-medium text-white">Editor: Line Numbers</p>
              <p className="text-[11px] text-[#858585]">Display line gutter numbers</p>
            </div>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...settings,
                  lineNumbers: settings.lineNumbers === 'on' ? 'off' : 'on',
                })
              }
              className={`rounded px-3 py-1 font-medium ${
                settings.lineNumbers === 'on'
                  ? 'bg-[#0078d4] text-white'
                  : 'bg-[#2a2a2a] text-[#cccccc]'
              }`}
            >
              {settings.lineNumbers === 'on' ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium text-white">Files: Auto Save</p>
              <p className="text-[11px] text-[#858585]">
                Automatically save edited files after 1.5s idle
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChange({ ...settings, autoSave: !settings.autoSave })}
              className={`rounded px-3 py-1 font-medium ${
                settings.autoSave
                  ? 'bg-[#0078d4] text-white'
                  : 'bg-[#2a2a2a] text-[#cccccc]'
              }`}
            >
              {settings.autoSave ? 'After Delay' : 'Off'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#2b2b2b] bg-[#181818] px-4 py-2.5 text-xs">
          <button
            type="button"
            onClick={onReset}
            className="text-[#858585] hover:text-white"
          >
            Reset to Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[#0078d4] px-3 py-1 font-medium text-white hover:bg-[#1a8ae0]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
