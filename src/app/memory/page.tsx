"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Brain,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { addOrMergeMemories, loadMemories, saveMemories } from "@/lib/storage";
import type { MemoryCategory, MemoryItem } from "@/lib/types";

const CATEGORIES: { value: MemoryCategory | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "identity", label: "Identity" },
  { value: "goal", label: "Goals" },
  { value: "preference", label: "Preferences" },
  { value: "person", label: "People" },
  { value: "task", label: "Tasks" },
  { value: "meeting", label: "Meetings" },
];

export default function MemoryPage() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [filter, setFilter] = useState<MemoryCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("preference");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editCat, setEditCat] = useState<MemoryCategory>("preference");

  useEffect(() => {
    setMemories(loadMemories());
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (filter !== "all" && m.category !== filter) return false;
      if (q && !m.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [memories, filter, search]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    const { all } = addOrMergeMemories([
      {
        category: newCategory,
        content: newContent.trim(),
        importance: 4,
        source: "manual",
      },
    ]);
    setMemories(all);
    setNewContent("");
  };

  const handleDelete = (id: string) => {
    const next = memories.filter((m) => m.id !== id);
    setMemories(next);
    saveMemories(next);
  };

  const startEdit = (m: MemoryItem) => {
    setEditingId(m.id);
    setEditText(m.content);
    setEditCat(m.category);
  };

  const saveEdit = (id: string) => {
    const trimmed = editText.trim();
    if (!trimmed) return;
    const next = memories.map((m) =>
      m.id === id
        ? {
            ...m,
            content: trimmed,
            category: editCat,
            updatedAt: new Date().toISOString(),
          }
        : m
    );
    setMemories(next);
    saveMemories(next);
    setEditingId(null);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(memories, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ultron-memories-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav memoryCount={memories.length} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.26em] text-cyan-300 uppercase">
              Neural Vault
            </p>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <Brain className="h-6 w-6 text-[#ff3046]" />
              <span>Ultron Memory</span>
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Facts saved automatically from your chats and meetings. Relevant memories are
              injected with every request.
            </p>
          </div>
          {memories.length > 0 && (
            <button
              type="button"
              onClick={exportJson}
              className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-200 hover:border-cyan-400/50"
            >
              <Download className="h-3.5 w-3.5 text-cyan-300" />
              <span>Export JSON</span>
            </button>
          )}
        </div>

        {/* Add Memory Form */}
        <form
          onSubmit={handleAdd}
          className="glass-panel rounded-2xl border border-white/10 p-4 flex flex-col sm:flex-row gap-2.5"
        >
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-zinc-200 focus:border-cyan-400/50 focus:outline-none"
          >
            {CATEGORIES.filter((c) => c.value !== "all").map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Add a fact for Ultron to remember (e.g. My goal is 100k YouTube subs)..."
            className="flex-1 rounded-xl border border-white/10 bg-black/70 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-[#ff3046]/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newContent.trim()}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#ff3046] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff495d] disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            <span>Save</span>
          </button>
        </form>

        {/* Search + Filter */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setFilter(c.value)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  filter === c.value
                    ? "border border-[#ff3046]/60 bg-[#ff3046]/20 text-white"
                    : "border border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memories..."
              className="w-full sm:w-56 rounded-full border border-white/10 bg-black/60 pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-cyan-400/50 focus:outline-none"
            />
          </div>
        </div>

        {/* Memory Cards */}
        {filtered.length === 0 ? (
          <div className="glass-panel rounded-2xl border border-white/10 p-8 text-center">
            <p className="text-sm text-zinc-300">No memories stored yet, Boss.</p>
            <p className="text-xs text-zinc-500 mt-1">
              Talk to Ultron or add facts above — Ultron extracts goals, people, tasks,
              and preferences automatically.
            </p>
          </div>
        ) : (
          <div className="grid gap-3">
            {filtered.map((m) => (
              <div
                key={m.id}
                className="glass-panel rounded-xl border border-white/10 p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-cyan-400/35 bg-cyan-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200">
                      {m.category}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      {m.source}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {editingId === m.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => saveEdit(m.id)}
                          className="rounded-lg bg-emerald-500/20 p-1.5 text-emerald-300 hover:bg-emerald-500/30"
                          title="Save"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg bg-white/10 p-1.5 text-zinc-300 hover:bg-white/20"
                          title="Cancel"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(m)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-cyan-300"
                          title="Edit memory"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m.id)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-[#ff3046]/20 hover:text-[#ff6b7b]"
                          title="Delete memory"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {editingId === m.id ? (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={editCat}
                      onChange={(e) => setEditCat(e.target.value as MemoryCategory)}
                      className="rounded-lg border border-white/10 bg-black/70 px-2.5 py-1.5 text-xs text-zinc-200"
                    >
                      {CATEGORIES.filter((c) => c.value !== "all").map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      className="flex-1 rounded-lg border border-cyan-400/40 bg-black/70 px-3 py-1.5 text-sm text-white focus:outline-none"
                    />
                  </div>
                ) : (
                  <p className="text-sm text-zinc-100 leading-relaxed">{m.content}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
