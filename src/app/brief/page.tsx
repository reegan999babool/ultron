"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  Volume2,
  X,
  Youtube,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { loadMemories, loadWatchlist, saveWatchlist } from "@/lib/storage";
import type {
  CalendarEventItem,
  MorningBriefResult,
  YouTubeDashboardData,
  YouTubeSuggestions,
} from "@/lib/types";
import { speakWithUltron } from "@/lib/voice";

export default function CommandCenterPage() {
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [hasCalendarWrite, setHasCalendarWrite] = useState(false);
  const [googleUser, setGoogleUser] = useState<{
    email?: string;
    name?: string;
  } | null>(null);

  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [newTicker, setNewTicker] = useState("");
  const [brief, setBrief] = useState<MorningBriefResult | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [calLoading, setCalLoading] = useState(false);
  const [eventSummary, setEventSummary] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [creatingEvent, setCreatingEvent] = useState(false);

  const [youtube, setYoutube] = useState<YouTubeDashboardData | null>(null);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytSuggestions, setYtSuggestions] = useState<YouTubeSuggestions | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [approvedIds, setApprovedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const loadGoogleData = useCallback(async () => {
    const timeZone =
      Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
    setCalLoading(true);
    setYtLoading(true);
    try {
      const [calRes, ytRes] = await Promise.all([
        fetch(`/api/google/calendar?timeZone=${encodeURIComponent(timeZone)}`),
        fetch("/api/google/youtube"),
      ]);
      if (calRes.ok) {
        const calData = await calRes.json();
        setEvents(calData.events || []);
      }
      if (ytRes.ok) {
        const ytData = await ytRes.json();
        setYoutube(ytData);
      }
    } catch {
      // handled per panel
    } finally {
      setCalLoading(false);
      setYtLoading(false);
    }
  }, []);

  useEffect(() => {
    setWatchlist(loadWatchlist());

    const params = new URLSearchParams(window.location.search);
    const urlError = params.get("error");
    if (urlError) {
      setError(`Google OAuth notice: ${urlError}`);
    }

    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        const integ = data?.integrations;
        if (!integ) return;
        setGoogleConfigured(Boolean(integ.googleOAuthConfigured));
        setGoogleConnected(Boolean(integ.googleConnected));
        setHasCalendarWrite(Boolean(integ.hasCalendarWrite));
        setGoogleUser(integ.googleUser || null);
        if (integ.googleConnected) {
          loadGoogleData();
        }
      })
      .catch(() => undefined);
  }, [loadGoogleData]);

  const handleAddTicker = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = newTicker.trim().toUpperCase();
    if (!sym) return;
    const updated = Array.from(new Set([...watchlist, sym]));
    setWatchlist(updated);
    saveWatchlist(updated);
    setNewTicker("");
  };

  const handleRemoveTicker = (sym: string) => {
    const updated = watchlist.filter((s) => s !== sym);
    setWatchlist(updated);
    saveWatchlist(updated);
  };

  const handleMorningBrief = async (speakAfter = true) => {
    setBriefLoading(true);
    setError(null);
    try {
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchlist,
          memories: loadMemories().slice(0, 12),
          timeZone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Morning Brief failed");
      setBrief(data.brief);
      if (Array.isArray(data.events)) setEvents(data.events);
      if (data.youtube) setYoutube(data.youtube);
      if (speakAfter && data.brief?.spokenScript) {
        speakWithUltron(data.brief.spokenScript, { browserFallback: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate brief");
    } finally {
      setBriefLoading(false);
    }
  };

  const handleGenerateYoutubeIdeas = async () => {
    if (!youtube) return;
    setSuggestLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/google/youtube/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          youtube,
          memories: loadMemories().slice(0, 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate suggestions");
      setYtSuggestions(data as YouTubeSuggestions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "YouTube suggestion failed");
    } finally {
      setSuggestLoading(false);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventSummary.trim() || !eventStart) return;
    setCreatingEvent(true);
    setError(null);
    try {
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/google/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: eventSummary.trim(),
          startIso: new Date(eventStart).toISOString(),
          timeZone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create event");
      setEventSummary("");
      setEventStart("");
      await loadGoogleData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add event");
    } finally {
      setCreatingEvent(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await fetch("/api/auth/google/logout", { method: "POST" });
    setGoogleConnected(false);
    setHasCalendarWrite(false);
    setGoogleUser(null);
    setEvents([]);
    setYoutube(null);
    setYtSuggestions(null);
  };

  const copyDraft = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setApprovedIds((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav googleConnected={googleConnected} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 space-y-6">
        {/* Header + Google OAuth Status */}
        <section className="glass-panel rounded-2xl border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.26em] text-cyan-300 uppercase">
              Command Center
            </p>
            <h1 className="text-2xl font-bold text-white">
              Morning Brief &amp; Google Intelligence
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              {googleConnected
                ? `Connected as ${googleUser?.email || googleUser?.name || "Google User"}`
                : "Sign in with Google using read-only scopes first for YouTube & Calendar."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!googleConnected ? (
              <a
                href="/api/auth/google?returnTo=/brief"
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                  googleConfigured
                    ? "bg-[#ff3046] text-white red-glow hover:bg-[#ff495d]"
                    : "border border-white/15 bg-white/5 text-zinc-300 hover:border-cyan-400/50"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Connect Google (Read-Only)</span>
              </a>
            ) : (
              <>
                {!hasCalendarWrite && (
                  <a
                    href="/api/auth/google?mode=write&returnTo=/brief"
                    className="flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-400/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Enable Calendar Write</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={loadGoogleData}
                  className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:border-cyan-400/50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sync</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectGoogle}
                  className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-400 hover:text-[#ff6b7b]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            )}
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-[#ff3046]/40 bg-[#ff3046]/10 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* MORNING BRIEF + WATCHLIST */}
        <section className="glass-panel rounded-2xl border border-cyan-400/25 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sun className="h-5 w-5 text-cyan-300" />
                <h2 className="text-lg font-bold text-white">Pre-Market Morning Brief</h2>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Combines today&apos;s calendar, YouTube numbers, and live stock news via Gemini
                Google Search grounding.
              </p>
            </div>

            <button
              type="button"
              disabled={briefLoading}
              onClick={() => handleMorningBrief(true)}
              className="flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff3046] to-[#d91e36] px-5 py-2.5 text-xs font-bold text-white red-glow hover:brightness-110 disabled:opacity-50"
            >
              {briefLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Scanning Markets...</span>
                </>
              ) : (
                <>
                  <TrendingUp className="h-4 w-4" />
                  <span>Run &amp; Speak Morning Brief</span>
                </>
              )}
            </button>
          </div>

          {/* Watchlist Editor */}
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Stock Watchlist
              </span>
              <form onSubmit={handleAddTicker} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTicker}
                  onChange={(e) => setNewTicker(e.target.value)}
                  placeholder="Add ticker (e.g. INFY.NS)"
                  className="rounded-full border border-white/10 bg-black/70 px-3 py-1 text-xs text-white placeholder-zinc-500 focus:border-cyan-400/50 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-full border border-cyan-400/40 bg-cyan-400/15 px-3 py-1 text-xs text-cyan-200 hover:bg-cyan-400/25"
                >
                  Add
                </button>
              </form>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {watchlist.map((sym) => (
                <span
                  key={sym}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-xs font-medium text-zinc-200"
                >
                  {sym}
                  <button
                    type="button"
                    onClick={() => handleRemoveTicker(sym)}
                    className="text-zinc-500 hover:text-[#ff6b7b]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {brief && (
            <div className="space-y-4 rounded-xl border border-white/10 bg-black/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-amber-400/50 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
                  {brief.disclaimer || "General info, not investment advice"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    speakWithUltron(brief.spokenScript, { browserFallback: true })
                  }
                  className="flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-200 hover:bg-cyan-400/20"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Replay Spoken Brief</span>
                </button>
              </div>

              <p className="text-sm leading-relaxed text-zinc-100">
                {brief.marketBrief}
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    Calendar Overview
                  </p>
                  <p className="mt-1 text-xs text-zinc-300">{brief.calendarSummary}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#ff6b7b]">
                    YouTube Snapshot
                  </p>
                  <p className="mt-1 text-xs text-zinc-300">{brief.youtubeSummary}</p>
                </div>
              </div>

              {brief.watchlistNotes?.length > 0 && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {brief.watchlistNotes.map((w, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{w.symbol}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${
                            w.sentiment === "bullish"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : w.sentiment === "bearish"
                              ? "bg-[#ff3046]/20 text-rose-300"
                              : "bg-zinc-700/40 text-zinc-300"
                          }`}
                        >
                          {w.sentiment}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-300">{w.headline}</p>
                    </div>
                  ))}
                </div>
              )}

              {brief.sources?.length > 0 && (
                <div className="border-t border-white/10 pt-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Grounded Web Sources
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {brief.sources.map((s, idx) => (
                      <a
                        key={idx}
                        href={s.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-cyan-300 hover:border-cyan-400/50"
                      >
                        <span className="truncate max-w-[180px]">{s.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* TWO-COLUMN GOOGLE MODULES: CALENDAR + YOUTUBE */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* TODAY'S CALENDAR */}
          <section className="glass-panel rounded-2xl border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-cyan-300" />
                <h2 className="text-base font-bold text-white">Today&apos;s Calendar</h2>
              </div>
              {calLoading && <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />}
            </div>

            {!googleConnected ? (
              <p className="text-xs text-zinc-400">
                Connect Google above to view today&apos;s meetings and let Ultron create
                events when you ask (e.g. &ldquo;meeting kal 4 baje set karo&rdquo;).
              </p>
            ) : events.length === 0 ? (
              <p className="text-xs text-zinc-400">No meetings remaining on today&apos;s calendar.</p>
            ) : (
              <div className="space-y-2">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-white/10 bg-black/40 p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{ev.summary}</p>
                      <p className="text-[11px] text-zinc-400">
                        {ev.allDay
                          ? "All day"
                          : new Date(ev.start).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                        {ev.location ? ` • ${ev.location}` : ""}
                      </p>
                    </div>
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noreferrer"
                        className="text-cyan-300 hover:text-cyan-200"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}

            {googleConnected && hasCalendarWrite && (
              <form
                onSubmit={handleCreateEvent}
                className="border-t border-white/10 pt-3 space-y-2"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Quick Schedule
                </p>
                <input
                  type="text"
                  value={eventSummary}
                  onChange={(e) => setEventSummary(e.target.value)}
                  placeholder="Meeting title..."
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white focus:border-cyan-400/50 focus:outline-none"
                />
                <div className="flex gap-2">
                  <input
                    type="datetime-local"
                    value={eventStart}
                    onChange={(e) => setEventStart(e.target.value)}
                    className="flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white focus:border-cyan-400/50 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={creatingEvent}
                    className="rounded-xl bg-cyan-400/20 border border-cyan-400/50 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/30 disabled:opacity-50"
                  >
                    {creatingEvent ? "Adding..." : "Add"}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* YOUTUBE DATA + APPROVAL-BASED IDEAS/DRAFTS */}
          <section className="glass-panel rounded-2xl border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Youtube className="h-5 w-5 text-[#ff3046]" />
                <h2 className="text-base font-bold text-white">YouTube Studio AI</h2>
              </div>
              {ytLoading && <Loader2 className="h-4 w-4 animate-spin text-[#ff3046]" />}
            </div>

            {!googleConnected ? (
              <p className="text-xs text-zinc-400">
                Connect Google (read-only) to inspect your channel stats, latest videos,
                top comments, and generate AI video ideas + draft replies for your approval.
              </p>
            ) : !youtube ? (
              <p className="text-xs text-zinc-400">
                No YouTube channel metrics loaded yet.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-white/10 bg-black/40 p-2.5">
                    <p className="text-[10px] uppercase text-zinc-400">Subs</p>
                    <p className="text-base font-bold text-white">
                      {youtube.channel.subscriberCount.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/40 p-2.5">
                    <p className="text-[10px] uppercase text-zinc-400">Views</p>
                    <p className="text-base font-bold text-cyan-300">
                      {youtube.channel.viewCount.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/40 p-2.5">
                    <p className="text-[10px] uppercase text-zinc-400">Videos</p>
                    <p className="text-base font-bold text-[#ff6b7b]">
                      {youtube.channel.videoCount.toLocaleString()}
                    </p>
                  </div>
                </div>

                {youtube.latestVideos.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Latest Uploads
                    </p>
                    {youtube.latestVideos.slice(0, 3).map((v) => (
                      <div
                        key={v.id}
                        className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs"
                      >
                        <p className="font-medium text-zinc-100 line-clamp-1">{v.title}</p>
                        <p className="text-[10px] text-zinc-400 mt-0.5">
                          {v.viewCount.toLocaleString()} views • {v.likeCount.toLocaleString()} likes •{" "}
                          {v.commentCount.toLocaleString()} comments
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  disabled={suggestLoading}
                  onClick={handleGenerateYoutubeIdeas}
                  className="w-full flex items-center justify-center gap-2 rounded-full border border-[#ff3046]/50 bg-[#ff3046]/15 px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff3046]/30 disabled:opacity-50"
                >
                  {suggestLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Drafting Ideas &amp; Replies...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 text-cyan-300" />
                      <span>Suggest Titles &amp; Draft Comment Replies</span>
                    </>
                  )}
                </button>

                {ytSuggestions && (
                  <div className="space-y-3 border-t border-white/10 pt-3">
                    {ytSuggestions.videoIdeas?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                          Recommended Video Ideas
                        </p>
                        {ytSuggestions.videoIdeas.map((idea, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-white/10 bg-black/50 p-3 text-xs space-y-1"
                          >
                            <p className="font-bold text-white">{idea.title}</p>
                            <p className="text-zinc-300">Hook: {idea.hook}</p>
                            <p className="text-[11px] text-zinc-400">{idea.angle}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {ytSuggestions.commentDrafts?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#ff6b7b]">
                          Comment Reply Drafts (Approve Before Posting)
                        </p>
                        {ytSuggestions.commentDrafts.map((d) => (
                          <div
                            key={d.commentId}
                            className="rounded-xl border border-white/10 bg-black/50 p-3 text-xs space-y-1.5"
                          >
                            <p className="text-[11px] text-zinc-400">
                              <strong className="text-zinc-200">{d.author}:</strong>{" "}
                              &ldquo;{d.originalComment}&rdquo;
                            </p>
                            <p className="text-zinc-100">{d.draftReply}</p>
                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => copyDraft(d.commentId, d.draftReply)}
                                className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-400/20"
                              >
                                {copiedId === d.commentId ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    <span>Approved &amp; Copied</span>
                                  </>
                                ) : approvedIds[d.commentId] ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    <span>Approved (Copy again)</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Approve &amp; Copy Reply</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
