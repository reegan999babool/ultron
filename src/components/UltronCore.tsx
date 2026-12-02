"use client";

import type { CoreState } from "@/lib/types";

interface UltronCoreProps {
  state: CoreState;
  audioLevel?: number; // 0..1
  wakeArmed?: boolean;
  onClick?: () => void;
}

const BARS = Array.from({ length: 28 }, (_, i) => i);

export function UltronCore({
  state,
  audioLevel = 0,
  wakeArmed = false,
  onClick,
}: UltronCoreProps) {
  const clamped = Math.min(1, Math.max(0, audioLevel));
  const coreScale =
    state === "speaking"
      ? 1 + clamped * 0.24
      : state === "listening" || state === "meeting"
      ? 1.05 + clamped * 0.16
      : state === "thinking"
      ? 0.96
      : 1;

  const isActive = state !== "idle";

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Ambient red & cyan halo */}
      <div
        className="pointer-events-none absolute h-72 w-72 rounded-full blur-3xl transition-all duration-300"
        style={{
          background:
            state === "thinking"
              ? "radial-gradient(circle, rgba(0,240,255,0.28) 0%, rgba(255,48,70,0.22) 45%, transparent 72%)"
              : "radial-gradient(circle, rgba(255,48,70,0.42) 0%, rgba(0,240,255,0.12) 52%, transparent 74%)",
          transform: `scale(${1 + clamped * 0.35})`,
          opacity: isActive ? 0.95 : wakeArmed ? 0.65 : 0.45,
        }}
      />

      {/* Listening / Meeting Radar Ripples */}
      {(state === "listening" || state === "meeting" || state === "speaking") && (
        <>
          <span
            className={`pointer-events-none absolute h-52 w-52 rounded-full border ${
              state === "speaking"
                ? "border-[#ff3046]/50"
                : "border-cyan-400/45"
            } animate-ripple`}
          />
          <span
            className="pointer-events-none absolute h-52 w-52 rounded-full border border-[#ff3046]/35 animate-ripple"
            style={{ animationDelay: "0.75s" }}
          />
        </>
      )}

      {/* Interactive Core Button Surface */}
      <button
        type="button"
        onClick={onClick}
        aria-label="Ultron Core"
        className="group relative flex h-56 w-56 sm:h-64 sm:w-64 items-center justify-center rounded-full focus:outline-none"
      >
        {/* Outer Cyan Dashed Telemetry Ring */}
        <svg
          viewBox="0 0 240 240"
          className={`absolute inset-0 h-full w-full ${
            state === "thinking" ? "animate-spin-fast" : "animate-spin-slow"
          }`}
        >
          <circle
            cx="120"
            cy="120"
            r="112"
            fill="none"
            stroke="#00f0ff"
            strokeOpacity={wakeArmed || isActive ? 0.55 : 0.25}
            strokeWidth="1.5"
            strokeDasharray="10 8 3 8"
          />
          <circle
            cx="120"
            cy="120"
            r="98"
            fill="none"
            stroke="#ff3046"
            strokeOpacity={isActive ? 0.8 : 0.4}
            strokeWidth="2"
            strokeDasharray="38 18"
          />
        </svg>

        {/* Inner Counter-Rotating Ring */}
        <svg
          viewBox="0 0 240 240"
          className="absolute inset-0 h-full w-full animate-spin-reverse"
        >
          <circle
            cx="120"
            cy="120"
            r="84"
            fill="none"
            stroke="#00f0ff"
            strokeOpacity={state === "thinking" ? 0.8 : 0.32}
            strokeWidth="1.4"
            strokeDasharray="24 14 4 14"
          />
        </svg>

        {/* Radial Reactive Bars (active when speaking or listening) */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {BARS.map((idx) => {
            const angle = (idx / BARS.length) * 360;
            const wave =
              state === "speaking" || state === "listening" || state === "meeting"
                ? 6 +
                  Math.abs(Math.sin(idx * 1.4 + clamped * 12)) *
                    (8 + clamped * 26)
                : 4;
            return (
              <span
                key={idx}
                className="absolute bottom-1/2 left-1/2 origin-bottom rounded-full transition-all duration-75"
                style={{
                  width: "2.5px",
                  height: `${wave}px`,
                  transform: `translateX(-50%) rotate(${angle}deg) translateY(-64px)`,
                  background:
                    idx % 2 === 0
                      ? "linear-gradient(to top, #ff3046, #ff8593)"
                      : "linear-gradient(to top, rgba(0,240,255,0.6), #00f0ff)",
                  opacity: isActive ? 0.92 : 0.28,
                }}
              />
            );
          })}
        </div>

        {/* Glowing Crimson Plasma Core */}
        <div
          className={`relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full transition-transform duration-100 ${
            state === "idle" ? "animate-core-pulse" : ""
          }`}
          style={{
            transform: `scale(${coreScale})`,
            background:
              "radial-gradient(circle at 38% 35%, #ffd2d7 0%, #ff475c 28%, #ff3046 58%, #7a0919 88%, #210207 100%)",
            boxShadow: `0 0 ${26 + clamped * 44}px rgba(255, 48, 70, ${
              0.65 + clamped * 0.35
            }), inset 0 0 22px rgba(255, 255, 255, 0.35)`,
          }}
        >
          {/* Inner Eye / Aperture */}
          <div
            className="h-12 w-12 rounded-full border border-white/40 bg-[#1a0307]/60 backdrop-blur-sm flex items-center justify-center"
            style={{
              boxShadow: "inset 0 0 14px rgba(0, 240, 255, 0.35)",
            }}
          >
            <div
              className="h-4 w-4 rounded-full bg-white transition-all duration-100"
              style={{
                boxShadow: "0 0 18px #ffffff, 0 0 28px #ff3046",
                transform: `scale(${1 + clamped * 0.55})`,
              }}
            />
          </div>
        </div>
      </button>

      {/* State Telemetry Readout */}
      <div className="mt-2 flex items-center gap-2 text-[11px] font-semibold tracking-[0.24em] uppercase">
        <span
          className={
            state === "thinking"
              ? "text-cyan-300"
              : state === "idle" && !wakeArmed
              ? "text-zinc-400"
              : "text-[#ff6b7b]"
          }
        >
          {state === "idle" && wakeArmed && 'Say "Hey Ultron" or tap mic'}
          {state === "idle" && !wakeArmed && "Core Standing By"}
          {state === "listening" && "Receiving Voice Input..."}
          {state === "thinking" && "Synthesizing Response..."}
          {state === "speaking" && "Ultron Transmitting"}
          {state === "meeting" && "Meeting Mode Active"}
        </span>
      </div>
    </div>
  );
}
