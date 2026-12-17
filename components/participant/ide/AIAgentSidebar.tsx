'use client';

import React, { useState } from 'react';
import { Bot, Check, Copy, Lock, Send, Sparkles, X } from 'lucide-react';
import type { AIPatchProposal, TeamBudgetSnapshot } from '@/types';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  requestId?: string;
}

export function AIAgentSidebar({
  aiBudget,
  activeFilePath,
  activeFileLanguage,
  isReadOnly,
  sending,
  proposals,
  onClose,
  onSendPrompt,
  onProposePatch,
  onPatchDecision,
}: {
  aiBudget: TeamBudgetSnapshot | null;
  activeFilePath: string | null;
  activeFileLanguage: string | null;
  isReadOnly: boolean;
  sending: boolean;
  proposals: AIPatchProposal[];
  onClose: () => void;
  onSendPrompt: (prompt: string) => Promise<{ request_id: string; reply: string } | null>;
  onProposePatch: (requestId: string, reply: string) => Promise<void>;
  onPatchDecision: (proposalId: string, decision: 'apply' | 'reject') => Promise<void>;
}) {
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isLocked = Boolean(aiBudget?.ai_locked);
  const remaining = aiBudget?.prompts_remaining ?? 0;
  const limit = aiBudget?.prompt_limit ?? 20;
  const pct = limit > 0 ? Math.min(100, Math.round(((limit - remaining) / limit) * 100)) : 100;

  async function submitPrompt(e?: React.FormEvent) {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text || sending || isLocked) return;

    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', content: text },
    ]);
    setPrompt('');

    const res = await onSendPrompt(text);
    if (res) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          requestId: res.request_id,
        },
      ]);
    }
  }

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-[#2b2b2b] bg-[#252526] text-xs text-[#cccccc]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#2b2b2b] px-3 py-2">
        <div className="flex items-center gap-2 font-semibold text-white">
          <Sparkles className="h-3.5 w-3.5 text-[#38bdf8]" />
          <span>AI AGENT</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              isLocked
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-[#007acc]/25 text-[#7dd3fc]'
            }`}
          >
            {isLocked ? 'LOCKED' : `${remaining}/${limit} prompts`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#cccccc] hover:bg-[#3c3c3c]"
            title="Close AI Agent"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quota Progress */}
      <div className="border-b border-[#2b2b2b] bg-[#1e1e1e] px-3 py-2">
        <div className="flex justify-between text-[10px] text-[#9d9d9d]">
          <span>Team AI Budget</span>
          <span>{limit - remaining} / {limit} used</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#333333]">
          <div
            className={`h-full transition-all ${
              isLocked ? 'bg-rose-500' : remaining <= 4 ? 'bg-amber-400' : 'bg-[#007acc]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Messages + Patch Queue */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {isLocked ? (
          <div className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>Stage 3 Global AI Lockdown is active. AI Agent is disabled.</span>
          </div>
        ) : null}

        {messages.length === 0 ? (
          <div className="rounded border border-[#333333] bg-[#1e1e1e] p-3 text-[11px] text-[#9d9d9d]">
            Ask AI Agent to generate code, debug errors, or propose a patch for{' '}
            <span className="font-mono text-[#7dd3fc]">
              {activeFilePath ?? 'your active file'}
            </span>
            . Changes are never applied without your approval.
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded border p-2.5 ${
                msg.role === 'user'
                  ? 'border-[#3c3c3c] bg-[#2d2d30] text-white'
                  : 'border-[#007acc]/40 bg-[#1e1e1e] text-[#d4d4d4]'
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-[10px] text-[#858585]">
                <span className="font-semibold uppercase">
                  {msg.role === 'user' ? 'You' : 'AI Agent'}
                </span>
                {msg.role === 'assistant' ? (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(msg.content);
                      setCopiedId(msg.id);
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                    className="inline-flex items-center gap-1 text-[#9d9d9d] hover:text-white"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedId === msg.id ? 'Copied' : 'Copy'}
                  </button>
                ) : null}
              </div>
              <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap font-sans text-[11px] leading-relaxed">
                {msg.content}
              </pre>
              {msg.role === 'assistant' && msg.requestId && activeFilePath && !isReadOnly ? (
                <button
                  type="button"
                  onClick={() => void onProposePatch(msg.requestId!, msg.content)}
                  className="mt-2 w-full rounded bg-[#0e639c] py-1 text-[11px] font-medium text-white hover:bg-[#1177bb]"
                >
                  Propose Patch → {activeFilePath.split('/').pop()}
                </button>
              ) : null}
            </div>
          ))
        )}

        {/* Pending Patch Approval Queue */}
        {proposals.length > 0 ? (
          <div className="space-y-2 border-t border-[#2b2b2b] pt-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#9d9d9d]">
              Patch Approval ({proposals.filter((p) => p.status === 'pending').length} pending)
            </p>
            {proposals.slice(0, 5).map((p) => (
              <div
                key={p.id}
                className="rounded border border-[#333333] bg-[#1e1e1e] p-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-mono text-[11px] text-[#7dd3fc]">
                    {p.file_path}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      p.status === 'approved'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.status === 'pending'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
                {p.status === 'pending' && !isReadOnly ? (
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onPatchDecision(p.id, 'apply')}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-emerald-600 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
                    >
                      <Check className="h-3 w-3" /> Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => void onPatchDecision(p.id, 'reject')}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#3c3c3c] py-1 text-[11px] text-[#cccccc] hover:bg-rose-600 hover:text-white"
                    >
                      <X className="h-3 w-3" /> Reject
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Prompt Input Footer */}
      <form onSubmit={submitPrompt} className="border-t border-[#2b2b2b] bg-[#1e1e1e] p-2.5">
        {activeFilePath ? (
          <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#858585]">
            <span className="truncate">Context: {activeFilePath}</span>
            <span>{activeFileLanguage}</span>
          </div>
        ) : null}
        <div className="rounded border border-[#3c3c3c] bg-[#252526] focus-within:border-[#007acc]">
          <textarea
            rows={3}
            disabled={isLocked || sending}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submitPrompt();
              }
            }}
            placeholder={
              isLocked
                ? 'Locked in Stage 3'
                : 'Ask AI Agent... (Enter to send, Shift+Enter newline)'
            }
            className="w-full resize-none bg-transparent p-2 text-xs text-white placeholder:text-[#6a6a6a] focus:outline-none"
          />
          <div className="flex items-center justify-between border-t border-[#333333] px-2 py-1">
            <span className="inline-flex items-center gap-1 text-[10px] text-[#858585]">
              <Bot className="h-3 w-3" /> Approval-based edits
            </span>
            <button
              type="submit"
              disabled={isLocked || sending || !prompt.trim()}
              className="inline-flex items-center gap-1 rounded bg-[#0e639c] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1177bb] disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
              {sending ? 'Thinking...' : 'Send'}
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
