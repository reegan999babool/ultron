"use client";

import type { ChatMessage, MemoryCategory, MemoryItem, UserSettings } from "./types";

const KEYS = {
  memories: "ultron_memories_v1",
  chat: "ultron_chat_v1",
  watchlist: "ultron_watchlist_v1",
  settings: "ultron_settings_v1",
};

export const DEFAULT_WATCHLIST = [
  "RELIANCE.NS",
  "TCS.NS",
  "HDFCBANK.NS",
  "NVDA",
  "AAPL",
];

export const DEFAULT_SETTINGS: UserSettings = {
  wakeWordEnabled: false,
  autoSpeak: true,
  speechLang: "en-IN",
  browserFallbackTts: true,
};

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadMemories(): MemoryItem[] {
  return safeRead<MemoryItem[]>(KEYS.memories, []);
}

export function saveMemories(memories: MemoryItem[]): void {
  safeWrite(KEYS.memories, memories);
}

export function addOrMergeMemories(
  incoming: { category: MemoryCategory; content: string; importance?: number; source?: MemoryItem["source"] }[]
): { all: MemoryItem[]; added: MemoryItem[] } {
  const current = loadMemories();
  const added: MemoryItem[] = [];
  const now = new Date().toISOString();

  for (const item of incoming) {
    const clean = item.content.trim();
    if (!clean) continue;
    const normalized = clean.toLowerCase();
    const duplicate = current.some(
      (existing) =>
        existing.content.toLowerCase() === normalized ||
        (existing.content.toLowerCase().includes(normalized) && normalized.length > 12) ||
        (normalized.includes(existing.content.toLowerCase()) && existing.content.length > 12)
    );
    if (duplicate) continue;

    const record: MemoryItem = {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      category: item.category,
      content: clean,
      source: item.source ?? "auto",
      importance: Math.min(5, Math.max(1, item.importance ?? 3)),
      createdAt: now,
      updatedAt: now,
    };
    current.unshift(record);
    added.push(record);
  }

  saveMemories(current);
  return { all: current, added };
}

/**
 * Ranks memories by core identity/goals + keyword overlap with the user's prompt + recency.
 */
export function selectRelevantMemories(
  memories: MemoryItem[],
  query: string,
  limit = 18
): MemoryItem[] {
  if (memories.length <= limit) return memories;

  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const scored = memories.map((m, idx) => {
    let score = m.importance * 2;
    if (m.category === "identity" || m.category === "goal") score += 4;
    if (m.category === "task") score += 2;
    const lower = m.content.toLowerCase();
    for (const token of tokens) {
      if (lower.includes(token)) score += 5;
    }
    // Slight recency boost
    score += Math.max(0, 3 - idx * 0.1);
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.m);
}

export function loadChatHistory(): ChatMessage[] {
  return safeRead<ChatMessage[]>(KEYS.chat, []);
}

export function saveChatHistory(messages: ChatMessage[]): void {
  // Keep last 80 turns to prevent localStorage bloat
  safeWrite(KEYS.chat, messages.slice(-80));
}

export function loadWatchlist(): string[] {
  return safeRead<string[]>(KEYS.watchlist, DEFAULT_WATCHLIST);
}

export function saveWatchlist(symbols: string[]): void {
  const cleaned = Array.from(
    new Set(
      symbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0 && s.length <= 20)
    )
  );
  safeWrite(KEYS.watchlist, cleaned);
}

export function loadSettings(): UserSettings {
  return { ...DEFAULT_SETTINGS, ...safeRead<Partial<UserSettings>>(KEYS.settings, {}) };
}

export function saveSettings(settings: UserSettings): void {
  safeWrite(KEYS.settings, settings);
}
