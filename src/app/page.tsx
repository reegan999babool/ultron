"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Ear,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Square,
  Sun,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { MeetingModal } from "@/components/MeetingModal";
import { TopNav } from "@/components/TopNav";
import { UltronCore } from "@/components/UltronCore";
import {
  addOrMergeMemories,
  loadChatHistory,
  loadMemories,
  loadSettings,
  loadWatchlist,
  saveChatHistory,
  saveSettings,
  selectRelevantMemories,
} from "@/lib/storage";
import type {
  ChatMessage,
  CoreState,
  MeetingSummaryResult,
  MemoryCategory,
  MorningBriefResult,
  UserSettings,
} from "@/lib/types";
import { playWakeChime, speakWithUltron, stopSpeaking } from "@/lib/voice";

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [alt: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const WAKE_REGEX = /\b(hey|ok|okay|hi)\s+(ultron|altron|ultra|electron|eltron)\b/i;

export default function HomePage() {
  const [coreState, setCoreState] = useState<CoreState>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [settings, setSettings] = useState<UserSettings>({
    wakeWordEnabled: false,
    autoSpeak: true,
    speechLang: "en-IN",
    browserFallbackTts: true,
  });
  const [memoryCount, setMemoryCount] = useState(0);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [quickBrief, setQuickBrief] = useState<MorningBriefResult | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const pushRecRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeRecRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeKeepAliveRef = useRef(false);
  const wakeAwaitingCommandRef = useRef(false);
  const coreStateRef = useRef<CoreState>("idle");
  const micLevelTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    coreStateRef.current = coreState;
  }, [coreState]);

  useEffect(() => {
    setMessages(loadChatHistory());
    setMemoryCount(loadMemories().length);
    setSettings(loadSettings());

    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        if (data?.integrations) {
          setGoogleConnected(Boolean(data.integrations.googleConnected));
          if (!data.integrations.gemini) {
            setStatusNotice("Add GEMINI_API_KEY in .env.local to activate Ultron's brain.");
          }
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const stopMicAnimation = () => {
    if (micLevelTimerRef.current) {
      clearInterval(micLevelTimerRef.current);
      micLevelTimerRef.current = null;
    }
    setAudioLevel(0);
  };

  const startMicAnimation = () => {
    stopMicAnimation();
    micLevelTimerRef.current = setInterval(() => {
      setAudioLevel(0.2 + Math.random() * 0.45);
    }, 110);
  };

  const speakReply = useCallback(
    async (text: string, force = false) => {
      if (!force && !settings.autoSpeak) return;
      wakeKeepAliveRef.current = false;
      try {
        wakeRecRef.current?.stop();
      } catch {
        // ignore
      }

      setCoreState("speaking");
      await speakWithUltron(text, {
        browserFallback: settings.browserFallbackTts,
        onStart: () => setCoreState("speaking"),
        onLevel: (lvl) => setAudioLevel(lvl),
        onEnd: () => {
          setAudioLevel(0);
          setCoreState("idle");
        },
      });
    },
    [settings.autoSpeak, settings.browserFallbackTts]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;

      const userMsg: ChatMessage = {
        id: `${Date.now()}-u`,
        role: "user",
        text: clean,
        timestamp: new Date().toISOString(),
      };

      const historySnapshot = [...messages, userMsg];
      setMessages(historySnapshot);
      saveChatHistory(historySnapshot);
      setInputText("");
      setInterimText("");
      setStatusNotice(null);
      setCoreState("thinking");
      stopMicAnimation();

      try {
        const allMemories = loadMemories();
        const relevant = selectRelevantMemories(allMemories, clean, 18);
        const timeZone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: clean,
            history: historySnapshot.slice(-10).map((m) => ({
              role: m.role,
              text: m.text,
            })),
            memories: relevant,
            localIsoTime: new Date().toISOString(),
            timeZone,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Ultron failed to respond.");
        }

        let savedLabels: string[] = [];
        if (Array.isArray(data.newMemories) && data.newMemories.length > 0) {
          const merged = addOrMergeMemories(
            data.newMemories.map(
              (m: { category?: string; content: string; importance?: number }) => ({
                category: (m.category as MemoryCategory) || "preference",
                content: m.content,
                importance: m.importance || 3,
                source: "auto" as const,
              })
            )
          );
          savedLabels = merged.added.map((a) => a.content);
          setMemoryCount(merged.all.length);
        }

        const ultronMsg: ChatMessage = {
          id: `${Date.now()}-a`,
          role: "ultron",
          text: data.reply,
          timestamp: new Date().toISOString(),
          savedMemories: savedLabels.length > 0 ? savedLabels : undefined,
          calendarAction: data.calendarAction || undefined,
        };

        const updated = [...historySnapshot, ultronMsg];
        setMessages(updated);
        saveChatHistory(updated);

        await speakReply(data.reply);
      } catch (err) {
        const errText =
          err instanceof Error ? err.message : "Communication failure, Boss.";
        setStatusNotice(errText);
        setCoreState("idle");
      }
    },
    [messages, speakReply]
  );

  // Wake Word continuous listener ("Hey Ultron")
  useEffect(() => {
    if (!settings.wakeWordEnabled || meetingOpen) {
      wakeKeepAliveRef.current = false;
      try {
        wakeRecRef.current?.stop();
      } catch {
        // ignore
      }
      return;
    }

    if (coreState === "speaking" || coreState === "thinking") {
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setStatusNotice("Wake phrase requires Chrome/Edge/Android Web Speech API.");
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = settings.speechLang;
    wakeKeepAliveRef.current = true;

    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const transcript = (res[0]?.transcript || "").trim();
        if (!transcript) continue;

        if (!res.isFinal) {
          interim += transcript + " ";
          if (wakeAwaitingCommandRef.current) {
            setInterimText(transcript);
          }
          continue;
        }

        // Final utterance
        if (wakeAwaitingCommandRef.current) {
          wakeAwaitingCommandRef.current = false;
          setInterimText("");
          sendMessage(transcript);
          return;
        }

        const match = transcript.match(WAKE_REGEX);
        if (match) {
          playWakeChime();
          const afterWake = transcript
            .slice((match.index ?? 0) + match[0].length)
            .replace(/^[,.\s:-]+/, "")
            .trim();

          if (afterWake.length >= 2) {
            setInterimText("");
            sendMessage(afterWake);
          } else {
            wakeAwaitingCommandRef.current = true;
            setCoreState("listening");
            startMicAnimation();
            setInterimText("Listening, Boss...");
          }
        }
      }
      if (interim && wakeAwaitingCommandRef.current) {
        setInterimText(interim.trim());
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed") {
        wakeKeepAliveRef.current = false;
        const next = { ...settings, wakeWordEnabled: false };
        setSettings(next);
        saveSettings(next);
        setStatusNotice("Microphone access denied for Wake Mode.");
      }
    };

    rec.onend = () => {
      if (
        wakeKeepAliveRef.current &&
        coreStateRef.current !== "speaking" &&
        coreStateRef.current !== "thinking"
      ) {
        try {
          rec.start();
        } catch {
          // ignore restart errors
        }
      }
    };

    wakeRecRef.current = rec;
    try {
      rec.start();
    } catch {
      // ignore if already started
    }

    return () => {
      wakeKeepAliveRef.current = false;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [settings, meetingOpen, coreState, sendMessage]);

  const handleBigMicTap = () => {
    if (coreState === "speaking") {
      stopSpeaking();
      setAudioLevel(0);
      setCoreState("idle");
      return;
    }

    if (coreState === "listening") {
      try {
        pushRecRef.current?.stop();
      } catch {
        // ignore
      }
      stopMicAnimation();
      setCoreState("idle");
      setInterimText("");
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setStatusNotice(
        "Voice mic requires Chrome, Edge, or Android browser (Web Speech API). Type below anytime, Boss."
      );
      return;
    }

    // Pause wake listener while push-to-talk runs
    wakeKeepAliveRef.current = false;
    try {
      wakeRecRef.current?.stop();
    } catch {
      // ignore
    }

    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = settings.speechLang;

    let captured = "";
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const chunk = ev.results[i][0]?.transcript || "";
        if (ev.results[i].isFinal) {
          captured += " " + chunk;
        } else {
          interim += chunk;
        }
      }
      setInterimText((captured + " " + interim).trim());
    };

    rec.onerror = (ev) => {
      stopMicAnimation();
      setCoreState("idle");
      if (ev.error === "not-allowed") {
        setStatusNotice("Microphone permission denied.");
      } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
        setStatusNotice(`Voice recognition error: ${ev.error}`);
      }
    };

    rec.onend = () => {
      stopMicAnimation();
      const finalText = captured.trim();
      setInterimText("");
      if (finalText) {
        sendMessage(finalText);
      } else {
        setCoreState("idle");
      }
    };

    pushRecRef.current = rec;
    try {
      playWakeChime();
      setCoreState("listening");
      startMicAnimation();
      setInterimText("Listening...");
      rec.start();
    } catch {
      stopMicAnimation();
      setCoreState("idle");
    }
  };

  const toggleSetting = <K extends keyof UserSettings>(
    key: K,
    value: UserSettings[K]
  ) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  };

  const handleQuickMorningBrief = async () => {
    setBriefLoading(true);
    setCoreState("thinking");
    setStatusNotice(null);
    try {
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchlist: loadWatchlist(),
          memories: loadMemories().slice(0, 12),
          timeZone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Morning Brief failed");
      const brief = data.brief as MorningBriefResult;
      setQuickBrief(brief);
      await speakReply(brief.spokenScript, true);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "Brief error");
      setCoreState("idle");
    } finally {
      setBriefLoading(false);
    }
  };

  const handleMeetingSummarized = async (
    summary: MeetingSummaryResult,
    savedCount: number
  ) => {
    setMemoryCount(loadMemories().length);
    const ultronMsg: ChatMessage = {
      id: `${Date.now()}-mtg`,
      role: "ultron",
      text: `Meeting Debrief — ${summary.title}: ${summary.summary}`,
      timestamp: new Date().toISOString(),
      savedMemories:
        savedCount > 0 ? [`Saved ${savedCount} meeting takeaways`] : undefined,
    };
    const next = [...messages, ultronMsg];
    setMessages(next);
    saveChatHistory(next);
    if (summary.spokenDebrief) {
      await speakReply(summary.spokenDebrief);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav
        coreState={coreState}
        wakeArmed={settings.wakeWordEnabled}
        memoryCount={memoryCount}
        googleConnected={googleConnected}
      />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pb-8 pt-4 sm:pt-6">
        {/* CENTER STAGE: ULTRON CORE + BIG MIC */}
        <section className="flex flex-col items-center justify-center py-2 sm:py-4">
          <UltronCore
            state={coreState}
            audioLevel={audioLevel}
            wakeArmed={settings.wakeWordEnabled}
            onClick={handleBigMicTap}
          />

          {/* Live Transcript Ticker */}
          <div className="mt-3 min-h-[24px] text-center">
            {interimText ? (
              <p className="inline-block rounded-full border border-cyan-400/30 bg-cyan-400/10 px-4 py-1 text-xs text-cyan-200">
                &ldquo;{interimText}&rdquo;
              </p>
            ) : statusNotice ? (
              <p className="inline-block rounded-full border border-[#ff3046]/40 bg-[#ff3046]/10 px-4 py-1 text-xs text-rose-200">
                {statusNotice}
              </p>
            ) : null}
          </div>

          {/* BIG MIC BUTTON */}
          <div className="mt-4 flex items-center gap-4">
            <button
              type="button"
              onClick={handleBigMicTap}
              aria-label={
                coreState === "listening"
                  ? "Stop listening"
                  : coreState === "speaking"
                  ? "Stop speaking"
                  : "Talk to Ultron"
              }
              className={`group relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-all active:scale-95 ${
                coreState === "listening"
                  ? "border-[#ff3046] bg-[#ff3046] text-white shadow-[0_0_38px_rgba(255,48,70,0.8)]"
                  : coreState === "speaking"
                  ? "border-cyan-400 bg-cyan-400/20 text-cyan-200 shadow-[0_0_30px_rgba(0,240,255,0.45)]"
                  : "border-[#ff3046]/70 bg-gradient-to-b from-[#ff3046]/30 to-black text-white red-glow hover:border-[#ff3046] hover:scale-105"
              }`}
            >
              {coreState === "listening" ? (
                <MicOff className="h-8 w-8" />
              ) : coreState === "speaking" ? (
                <Square className="h-7 w-7 fill-current" />
              ) : (
                <Mic className="h-8 w-8 text-[#ff8593] group-hover:text-white" />
              )}
            </button>
          </div>

          {/* Quick Controls Bar */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() =>
                toggleSetting("wakeWordEnabled", !settings.wakeWordEnabled)
              }
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                settings.wakeWordEnabled
                  ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200 cyan-glow"
                  : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25"
              }`}
            >
              <Ear className="h-3.5 w-3.5" />
              <span>&ldquo;Hey Ultron&rdquo; {settings.wakeWordEnabled ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => setMeetingOpen(true)}
              className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-[#ff3046]/50 hover:text-white transition"
            >
              <Users className="h-3.5 w-3.5 text-[#ff6b7b]" />
              <span>Meeting Mode</span>
            </button>

            <button
              type="button"
              disabled={briefLoading}
              onClick={handleQuickMorningBrief}
              className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-cyan-400/50 hover:text-cyan-200 transition disabled:opacity-50"
            >
              <Sun className="h-3.5 w-3.5 text-cyan-300" />
              <span>{briefLoading ? "Briefing..." : "Morning Brief"}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleSetting("autoSpeak", !settings.autoSpeak)}
              className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-white transition"
              title="Toggle spoken replies"
            >
              {settings.autoSpeak ? (
                <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-zinc-500" />
              )}
              <span>{settings.autoSpeak ? "Voice ON" : "Muted"}</span>
            </button>

            <select
              aria-label="Voice recognition language"
              value={settings.speechLang}
              onChange={(e) =>
                toggleSetting(
                  "speechLang",
                  e.target.value as UserSettings["speechLang"]
                )
              }
              className="rounded-full border border-white/10 bg-[#0b0e16] px-3 py-1.5 text-xs text-zinc-300 focus:border-cyan-400/50 focus:outline-none"
            >
              <option value="en-IN">EN + Hinglish (IN)</option>
              <option value="en-US">English (US)</option>
              <option value="hi-IN">Hindi (IN)</option>
            </select>
          </div>
        </section>

        {/* Inline Quick Morning Brief Drawer */}
        {quickBrief && (
          <section className="glass-panel mt-3 rounded-2xl border border-cyan-400/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-cyan-300" />
                <span className="text-xs font-bold tracking-wider uppercase text-white">
                  Morning Brief
                </span>
                <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  {quickBrief.disclaimer}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/brief"
                  className="text-[11px] text-cyan-300 hover:underline"
                >
                  Open Full Command Center
                </Link>
                <button
                  type="button"
                  onClick={() => setQuickBrief(null)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-200">
              {quickBrief.marketBrief}
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 text-[11px] text-zinc-400">
              <div className="rounded-lg bg-white/[0.03] p-2">
                <strong className="text-zinc-200">Calendar:</strong>{" "}
                {quickBrief.calendarSummary}
              </div>
              <div className="rounded-lg bg-white/[0.03] p-2">
                <strong className="text-zinc-200">YouTube:</strong>{" "}
                {quickBrief.youtubeSummary}
              </div>
            </div>
          </section>
        )}

        {/* TEXT INPUT + CHAT HISTORY BELOW */}
        <section className="glass-panel mt-5 flex flex-1 flex-col rounded-2xl border border-white/10 p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-[11px] font-semibold tracking-[0.22em] uppercase text-zinc-400">
              Transmission Log
            </span>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  saveChatHistory([]);
                }}
                className="text-[11px] text-zinc-500 hover:text-[#ff6b7b]"
              >
                Clear log
              </button>
            )}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto max-h-[340px] pr-1">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Sparkles className="h-6 w-6 text-[#ff3046]/80 mb-2" />
                <p className="text-sm text-zinc-300">
                  Ready when you are, Boss.
                </p>
                <p className="mt-1 max-w-md text-xs text-zinc-500">
                  Tap the mic or say &ldquo;Hey Ultron&rdquo; in English or Hinglish — e.g.
                  &ldquo;Mera naam yaad rakho&rdquo; or &ldquo;Meeting kal 4 baje set karo&rdquo;.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "border border-cyan-400/30 bg-cyan-400/10 text-cyan-50"
                        : "border border-[#ff3046]/30 bg-[#ff3046]/[0.08] text-zinc-100"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-3 text-[10px] font-semibold tracking-wider uppercase">
                      <span
                        className={
                          msg.role === "user" ? "text-cyan-300" : "text-[#ff6b7b]"
                        }
                      >
                        {msg.role === "user" ? "Boss" : "Ultron"}
                      </span>
                      {msg.role === "ultron" && (
                        <button
                          type="button"
                          onClick={() => speakReply(msg.text, true)}
                          className="text-zinc-400 hover:text-cyan-300"
                          title="Replay voice"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p>{msg.text}</p>

                    {msg.savedMemories && msg.savedMemories.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {msg.savedMemories.map((mem, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] text-cyan-200"
                          >
                            Memory saved: {mem}
                          </span>
                        ))}
                      </div>
                    )}

                    {msg.calendarAction && (
                      <div className="mt-2 rounded-lg border border-white/10 bg-black/40 p-2 text-[11px] text-zinc-300">
                        <div className="flex items-center gap-1.5 font-semibold text-white">
                          <CalendarPlus className="h-3.5 w-3.5 text-cyan-300" />
                          <span>{msg.calendarAction.message}</span>
                        </div>
                        {msg.calendarAction.status === "needs_auth" && (
                          <a
                            href="/api/auth/google?returnTo=/"
                            className="mt-1.5 inline-block rounded-full bg-cyan-400/20 px-2.5 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-400/30"
                          >
                            Connect Google
                          </a>
                        )}
                        {msg.calendarAction.status === "needs_write_scope" && (
                          <a
                            href="/api/auth/google?mode=write&returnTo=/"
                            className="mt-1.5 inline-block rounded-full bg-[#ff3046]/25 px-2.5 py-0.5 text-[10px] text-rose-200 hover:bg-[#ff3046]/40"
                          >
                            Grant Calendar Write Scope
                          </a>
                        )}
                        {msg.calendarAction.htmlLink && (
                          <a
                            href={msg.calendarAction.htmlLink}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block text-[10px] text-cyan-300 underline"
                          >
                            View in Google Calendar
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Text Fallback Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(inputText);
            }}
            className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Command Ultron (English or Hinglish), Boss..."
              className="flex-1 rounded-full border border-white/10 bg-black/60 px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-[#ff3046]/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || coreState === "thinking"}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ff3046] text-white shadow-[0_0_16px_rgba(255,48,70,0.45)] hover:bg-[#ff495d] disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </main>

      <MeetingModal
        open={meetingOpen}
        speechLang={settings.speechLang}
        onClose={() => setMeetingOpen(false)}
        onSummarized={handleMeetingSummarized}
      />
    </div>
  );
}
