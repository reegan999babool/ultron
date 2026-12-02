"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Mic, MicOff, Sparkles, X } from "lucide-react";
import { addOrMergeMemories, loadMemories } from "@/lib/storage";
import type { MeetingSummaryResult } from "@/lib/types";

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

interface MeetingModalProps {
  open: boolean;
  speechLang: string;
  onClose: () => void;
  onSummarized: (summary: MeetingSummaryResult, savedMemoriesCount: number) => void;
}

export function MeetingModal({
  open,
  speechLang,
  onClose,
  onSummarized,
}: MeetingModalProps) {
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [summarizing, setSummarizing] = useState(false);
  const [result, setResult] = useState<MeetingSummaryResult | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const keepAliveRef = useRef(false);

  useEffect(() => {
    if (!open) {
      keepAliveRef.current = false;
      recRef.current?.stop();
      setRecording(false);
      return;
    }
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  const startListening = () => {
    setError(null);
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setError("Web Speech API is not supported in this browser. You can paste notes below.");
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang || "en-IN";
    keepAliveRef.current = true;

    rec.onresult = (ev) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const text = ev.results[i][0]?.transcript || "";
        if (ev.results[i].isFinal) {
          finalChunk += text + " ";
        } else {
          interimChunk += text;
        }
      }
      if (finalChunk.trim()) {
        setTranscript((prev) => (prev ? `${prev.trim()} ${finalChunk.trim()}` : finalChunk.trim()));
      }
      setInterim(interimChunk);
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed") {
        keepAliveRef.current = false;
        setRecording(false);
        setError("Microphone permission denied.");
      }
    };

    rec.onend = () => {
      setInterim("");
      if (keepAliveRef.current) {
        try {
          rec.start();
        } catch {
          setRecording(false);
        }
      } else {
        setRecording(false);
      }
    };

    recRef.current = rec;
    try {
      rec.start();
      setRecording(true);
    } catch {
      setError("Could not start microphone capture.");
    }
  };

  const stopListening = () => {
    keepAliveRef.current = false;
    recRef.current?.stop();
    setRecording(false);
    setInterim("");
  };

  const handleSummarize = async () => {
    stopListening();
    const combined = `${transcript} ${interim}`.trim();
    if (combined.length < 10) {
      setError("Record or paste at least a short conversation before summarizing.");
      return;
    }

    setSummarizing(true);
    setError(null);
    try {
      const res = await fetch("/api/meeting/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: combined,
          memories: loadMemories().slice(0, 12),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to summarize meeting");
      }

      const toSave = [
        {
          category: "meeting" as const,
          content: `${data.title}: ${data.summary}`,
          importance: 4,
          source: "meeting" as const,
        },
        ...(Array.isArray(data.memoriesToSave)
          ? data.memoriesToSave.map(
              (m: { category?: string; content: string; importance?: number }) => ({
                category: (m.category as "meeting" | "task" | "person") || "task",
                content: m.content,
                importance: m.importance || 3,
                source: "meeting" as const,
              })
            )
          : []),
      ];

      const { added } = addOrMergeMemories(toSave);
      setSavedCount(added.length);
      setResult(data as MeetingSummaryResult);
      onSummarized(data as MeetingSummaryResult, added.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summarization error");
    } finally {
      setSummarizing(false);
    }
  };

  if (!open) return null;

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const secs = String(elapsedSec % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="glass-panel relative w-full max-w-2xl rounded-2xl border border-[#ff3046]/35 p-5 sm:p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.26em] text-cyan-300 uppercase">
              Speakerphone Capture
            </p>
            <h2 className="text-lg font-bold text-white">Ultron Meeting Mode</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopListening();
              onClose();
            }}
            className="rounded-full border border-white/10 p-2 text-zinc-400 hover:border-[#ff3046]/50 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={recording ? stopListening : startListening}
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                recording
                  ? "bg-[#ff3046] text-white shadow-[0_0_24px_rgba(255,48,70,0.5)]"
                  : "border border-cyan-400/40 bg-cyan-400/10 text-cyan-200 hover:bg-cyan-400/20"
              }`}
            >
              {recording ? (
                <>
                  <MicOff className="h-4 w-4" />
                  <span>Pause Capture</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  <span>Start Listening</span>
                </>
              )}
            </button>
            <span className="font-mono text-xs text-zinc-400">
              {recording ? (
                <span className="text-[#ff6b7b]">REC {mins}:{secs}</span>
              ) : (
                <span>{mins}:{secs}</span>
              )}
            </span>
          </div>

          <button
            type="button"
            disabled={summarizing}
            onClick={handleSummarize}
            className="flex items-center gap-2 rounded-full border border-[#ff3046]/60 bg-[#ff3046]/20 px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff3046]/35 disabled:opacity-50"
          >
            {summarizing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-cyan-300" />
                <span>End &amp; Save Summary</span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-[#ff3046]/40 bg-[#ff3046]/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="mt-4">
          <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
            Live Transcript (editable)
          </label>
          <textarea
            value={transcript + (interim ? ` ${interim}` : "")}
            onChange={(e) => setTranscript(e.target.value)}
            rows={6}
            placeholder="Put your call on speaker and tap Start Listening, or paste meeting notes here..."
            className="w-full rounded-xl border border-white/10 bg-black/60 p-3 text-sm text-zinc-100 placeholder-zinc-600 focus:border-cyan-400/50 focus:outline-none"
          />
        </div>

        {result && (
          <div className="mt-5 space-y-3 rounded-xl border border-cyan-400/30 bg-cyan-400/[0.04] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">{result.title}</h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Saved {savedCount} to Memory
              </span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">{result.summary}</p>

            {result.keyDecisions?.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 mb-1">
                  Key Decisions
                </p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-zinc-300">
                  {result.keyDecisions.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.actionItems?.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#ff6b7b] mb-1">
                  Action Items
                </p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-zinc-200">
                  {result.actionItems.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
