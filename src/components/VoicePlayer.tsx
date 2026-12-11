"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SourceDoc } from "@/lib/engine/types";
import { formatTime } from "@/lib/transcript";
import { PauseIcon, PlayIcon } from "./icons";

/** Ask the player for `sourceId` to play from `t` seconds (used by "said at" buttons). */
export const PLAY_EVENT = "unvague:play";
export function playVoiceAt(sourceId: string, t: number) {
  window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: { sourceId, t } }));
}

export interface VoiceMark {
  id: string;
  t: number;
  tone: "confirmed" | "unclear";
  label: string;
}

const BARS = 96;

/** Loudness per slice, scaled so the loudest slice fills the height. */
function peaksOf(buffer: AudioBuffer): number[] {
  const data = buffer.getChannelData(0);
  const size = Math.max(1, Math.floor(data.length / BARS));
  const out: number[] = [];
  for (let b = 0; b < BARS; b++) {
    let sum = 0;
    const from = b * size;
    for (let i = from; i < Math.min(data.length, from + size); i++) sum += data[i] * data[i];
    out.push(Math.sqrt(sum / size));
  }
  const max = Math.max(...out, 1e-6);
  return out.map((v) => Math.max(0.06, v / max));
}

type AC = typeof AudioContext;
const audioContextClass = (): AC | undefined =>
  typeof window === "undefined" ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext);

/**
 * Voice-note player with a waveform and a mark for every point found in it.
 *
 * Recordings made in the browser (WebM) carry no duration, so a plain <audio> element can't jump
 * to a moment in them. The note is decoded once and played with Web Audio from the exact second
 * asked for. Formats the browser can't decode fall back to the <audio> element.
 */
export function VoicePlayer({
  source,
  marks = [],
  onMark,
  className = "",
}: {
  source: SourceDoc;
  marks?: VoiceMark[];
  onMark?: (id: string) => void;
  className?: string;
}) {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [mode, setMode] = useState<"loading" | "web" | "native">("loading");
  const [decoded, setDecoded] = useState(0);
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [flash, setFlash] = useState(false);
  const duration = decoded || source.duration || 0;

  const root = useRef<HTMLDivElement>(null);
  const native = useRef<HTMLAudioElement>(null);
  const buffer = useRef<AudioBuffer | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const node = useRef<AudioBufferSourceNode | null>(null);
  const zeroAt = useRef(0);
  const raf = useRef(0);
  const pending = useRef<number | null>(null);

  const url = useMemo(
    () => (source.audio && typeof window !== "undefined" ? URL.createObjectURL(source.audio) : null),
    [source.audio],
  );
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const stopNode = () => {
    const n = node.current;
    node.current = null;
    cancelAnimationFrame(raf.current);
    if (n) {
      n.onended = null;
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
  };

  const tick = () => {
    raf.current = requestAnimationFrame(() => {
      if (ctx.current && node.current && buffer.current) {
        setPos(Math.min(buffer.current.duration, ctx.current.currentTime - zeroAt.current));
        tick();
      }
    });
  };

  const playFrom = (t: number) => {
    const b = buffer.current;
    if (mode === "native" && native.current) {
      const el = native.current;
      el.currentTime = Math.max(0, t);
      void el.play().catch(() => {});
      return;
    }
    if (!b) {
      pending.current = t; // still decoding: play as soon as it's ready
      return;
    }
    const AC = audioContextClass();
    if (!AC) return;
    stopNode();
    if (!ctx.current) ctx.current = new AC();
    void ctx.current.resume();
    const from = Math.min(Math.max(0, t), Math.max(0, b.duration - 0.05));
    const n = ctx.current.createBufferSource();
    n.buffer = b;
    n.connect(ctx.current.destination);
    n.onended = () => {
      if (node.current !== n) return;
      node.current = null;
      cancelAnimationFrame(raf.current);
      setPlaying(false);
      setPos(b.duration);
    };
    n.start(0, from);
    zeroAt.current = ctx.current.currentTime - from;
    node.current = n;
    setPos(from);
    setPlaying(true);
    tick();
  };

  const pause = () => {
    if (mode === "native") {
      native.current?.pause();
      return;
    }
    if (ctx.current && node.current) setPos(ctx.current.currentTime - zeroAt.current);
    stopNode();
    setPlaying(false);
  };

  const seek = (t: number) => {
    const to = Math.min(Math.max(0, t), duration || 0);
    if (playing) playFrom(to);
    else {
      setPos(to);
      if (mode === "native" && native.current) native.current.currentTime = to;
    }
  };

  // Decode once per recording.
  useEffect(() => {
    if (!source.audio) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await source.audio!.arrayBuffer();
        const Offline = typeof OfflineAudioContext === "undefined" ? undefined : OfflineAudioContext;
        const AC = audioContextClass();
        const decoder = Offline ? new Offline(1, 1, 44_100) : AC ? new AC() : null;
        if (!decoder) throw new Error("no Web Audio");
        const b = await decoder.decodeAudioData(data);
        if (cancelled) return;
        buffer.current = b;
        setDecoded(b.duration);
        setPeaks(peaksOf(b));
        setMode("web");
      } catch {
        if (!cancelled) setMode("native");
      }
    })();
    return () => {
      cancelled = true;
      stopNode();
      void ctx.current?.close().catch(() => {});
      ctx.current = null;
    };
  }, [source.audio]);

  // A request that arrived while decoding.
  useEffect(() => {
    if (mode === "web" && pending.current !== null) {
      const t = pending.current;
      pending.current = null;
      playFrom(t);
    }
  });

  // "said at" buttons anywhere on the page.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ sourceId: string; t: number }>).detail;
      if (!d || d.sourceId !== source.id) return;
      playFrom(d.t);
      root.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      setFlash(true);
      setTimeout(() => setFlash(false), 900);
    };
    window.addEventListener(PLAY_EVENT, on);
    return () => window.removeEventListener(PLAY_EVENT, on);
  });

  if (!source.audio || !url) return null;
  const pct = duration ? Math.min(100, (pos / duration) * 100) : 0;
  const atEnd = duration > 0 && pos >= duration - 0.05;

  return (
    <div
      ref={root}
      className={`rounded-2xl border bg-paper p-3 transition-[border-color,box-shadow] duration-300 ${
        flash ? "border-ink shadow-[0_0_0_4px_rgba(215,247,91,0.55)]" : "border-line"
      } ${className}`}
    >
      {mode === "native" && (
        <audio
          ref={native}
          src={url}
          preload="metadata"
          className="hidden"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        />
      )}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (playing ? pause() : playFrom(atEnd ? 0 : pos))}
          disabled={mode === "loading"}
          aria-label={playing ? "Pause voice note" : "Play voice note"}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-white transition-transform hover:scale-105 active:scale-95 disabled:opacity-40"
        >
          {playing ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="ml-0.5 h-4 w-4" />}
        </button>
        <div className="relative min-w-0 flex-1">
          <div
            aria-hidden
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              seek(((e.clientX - r.left) / r.width) * duration);
            }}
            className="relative flex h-11 cursor-pointer items-center gap-px"
          >
            {(peaks ?? Array.from({ length: BARS }, () => 0.12)).map((p, i) => (
              <span
                key={i}
                style={{ height: `${Math.round(p * 100)}%` }}
                className={`min-w-px flex-1 rounded-full transition-colors ${
                  (i + 0.5) / BARS <= pct / 100 ? "bg-ink" : "bg-ink/20"
                } ${mode === "loading" ? "animate-pulse" : ""}`}
              />
            ))}
            <span
              className="pointer-events-none absolute inset-y-0 w-0.5 rounded-full bg-[#9bbf00]"
              style={{ left: `${pct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(duration))}
            step={1}
            value={Math.round(pos)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Position in the voice note"
            aria-valuetext={`${formatTime(pos)} of ${formatTime(duration)}`}
            className="sr-only"
          />
          {marks.length > 0 && duration > 0 && (
            <div className="relative mt-0.5 h-6">
              {marks.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onMark?.(m.id);
                    playFrom(m.t);
                  }}
                  aria-label={`${m.label}, said at ${formatTime(m.t)}`}
                  title={`${m.label} · ${formatTime(m.t)}`}
                  style={{ left: `${Math.min(100, (m.t / duration) * 100)}%` }}
                  className="group absolute top-0 grid h-6 w-6 -translate-x-1/2 place-items-center"
                >
                  <span
                    className={`h-3 w-3 rounded-full ring-2 ring-paper transition-transform group-hover:scale-150 ${
                      m.tone === "confirmed" ? "bg-[#1e9e57]" : "bg-[#e3a008]"
                    }`}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="shrink-0 font-mono text-xs tabular-nums text-ink-2">
          {formatTime(pos)} / {formatTime(duration)}
        </span>
      </div>
    </div>
  );
}
