"use client";

let activeAudio: HTMLAudioElement | null = null;
let activeRaf: number | null = null;
let activeCtx: AudioContext | null = null;
let activeUrl: string | null = null;

export function playTone(freqStart: number, freqEnd: number, durationMs = 170): void {
  if (typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freqStart, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(
      freqEnd,
      ctx.currentTime + durationMs / 1000
    );
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, durationMs + 100);
  } catch {
    // Ignore audio context restrictions
  }
}

export function playWakeChime(): void {
  playTone(540, 980, 160);
}

export function stopSpeaking(): void {
  if (activeRaf !== null) {
    cancelAnimationFrame(activeRaf);
    activeRaf = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }
  if (activeUrl) {
    URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }
  if (activeCtx) {
    activeCtx.close().catch(() => undefined);
    activeCtx = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export interface SpeakOptions {
  onStart?: () => void;
  onLevel?: (level: number) => void;
  onEnd?: () => void;
  browserFallback?: boolean;
}

async function buildStreamAudioUrl(res: Response): Promise<string> {
  const canUseMediaSource =
    typeof window !== "undefined" &&
    "MediaSource" in window &&
    typeof MediaSource.isTypeSupported === "function" &&
    MediaSource.isTypeSupported("audio/mpeg") &&
    Boolean(res.body);

  if (!canUseMediaSource || !res.body) {
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  const mediaSource = new MediaSource();
  const objectUrl = URL.createObjectURL(mediaSource);
  const reader = res.body.getReader();

  mediaSource.addEventListener(
    "sourceopen",
    () => {
      let sourceBuffer: SourceBuffer;
      try {
        sourceBuffer = mediaSource.addSourceBuffer("audio/mpeg");
      } catch {
        reader.cancel().catch(() => undefined);
        return;
      }

      const queue: Uint8Array[] = [];
      let streamDone = false;
      let appending = false;

      const pumpNext = () => {
        if (appending || sourceBuffer.updating) return;
        const next = queue.shift();
        if (next) {
          appending = true;
          try {
            sourceBuffer.appendBuffer(next.buffer.slice(next.byteOffset, next.byteOffset + next.byteLength) as ArrayBuffer);
          } catch {
            appending = false;
          }
        } else if (streamDone && mediaSource.readyState === "open") {
          try {
            mediaSource.endOfStream();
          } catch {
            // Ignore endOfStream error
          }
        }
      };

      sourceBuffer.addEventListener("updateend", () => {
        appending = false;
        pumpNext();
      });

      (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) {
              streamDone = true;
              pumpNext();
              break;
            }
            if (value && value.byteLength > 0) {
              queue.push(value);
              pumpNext();
            }
          }
        } catch {
          streamDone = true;
          pumpNext();
        }
      })();
    },
    { once: true }
  );

  return objectUrl;
}

export async function speakWithUltron(
  text: string,
  options: SpeakOptions = {}
): Promise<{ engine: "elevenlabs" | "browser" | "none" }> {
  stopSpeaking();
  const clean = text.trim();
  if (!clean) {
    options.onEnd?.();
    return { engine: "none" };
  }

  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clean }),
    });

    if (res.ok && res.body) {
      const url = await buildStreamAudioUrl(res);
      activeUrl = url;

      const audio = new Audio(url);
      audio.crossOrigin = "anonymous";
      activeAudio = audio;

      let analyser: AnalyserNode | null = null;
      let dataArray: Uint8Array<ArrayBuffer> | null = null;
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (Ctx) {
          const ctx = new Ctx();
          activeCtx = ctx;
          const src = ctx.createMediaElementSource(audio);
          analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          analyser.connect(ctx.destination);
          dataArray = new Uint8Array(analyser.frequencyBinCount);
        }
      } catch {
        analyser = null;
      }

      options.onStart?.();

      const tick = () => {
        if (!activeAudio) return;
        if (analyser && dataArray) {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / (dataArray.length * 255);
          options.onLevel?.(Math.min(1, avg * 2.4));
        } else {
          options.onLevel?.(0.35 + Math.abs(Math.sin(Date.now() / 120)) * 0.45);
        }
        activeRaf = requestAnimationFrame(tick);
      };
      activeRaf = requestAnimationFrame(tick);

      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });

      stopSpeaking();
      options.onLevel?.(0);
      options.onEnd?.();
      return { engine: "elevenlabs" };
    }
  } catch {
    // Fall through to browser speechSynthesis
  }

  if (
    options.browserFallback !== false &&
    typeof window !== "undefined" &&
    "speechSynthesis" in window
  ) {
    options.onStart?.();
    await new Promise<void>((resolve) => {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 1.03;
      utter.pitch = 0.88;
      let interval: ReturnType<typeof setInterval> | null = null;

      utter.onstart = () => {
        interval = setInterval(() => {
          options.onLevel?.(0.25 + Math.random() * 0.65);
        }, 90);
      };
      const done = () => {
        if (interval) clearInterval(interval);
        options.onLevel?.(0);
        resolve();
      };
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
    });
    options.onEnd?.();
    return { engine: "browser" };
  }

  options.onEnd?.();
  return { engine: "none" };
}
