"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { SpokenLanguage } from "@/lib/extract";
import { formatTime, MAX_RECORD_SECONDS } from "@/lib/transcript";
import { MicIcon } from "./icons";

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

/* The language voice notes are spoken in, remembered in this browser. */
const SPOKEN_KEY = "unvague:spoken";
const SPOKEN_EVENT = "unvague:spoken";

export function readSpoken(): SpokenLanguage {
  if (typeof window === "undefined") return "auto";
  try {
    const v = localStorage.getItem(SPOKEN_KEY);
    return v === "hi" || v === "en" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function useSpokenLanguage(): [SpokenLanguage, (l: SpokenLanguage) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      window.addEventListener(SPOKEN_EVENT, cb);
      return () => window.removeEventListener(SPOKEN_EVENT, cb);
    },
    readSpoken,
    () => "auto" as SpokenLanguage,
  );
  const set = (l: SpokenLanguage) => {
    try {
      localStorage.setItem(SPOKEN_KEY, l);
    } catch {
      /* storage can be unavailable; the choice then lasts until reload */
    }
    window.dispatchEvent(new Event(SPOKEN_EVENT));
  };
  return [value, set];
}

/** "Voice notes in: Auto / Hindi / English" beside the Record button. */
export function SpokenLanguagePicker() {
  const [lang, setLang] = useSpokenLanguage();
  return (
    <label className="flex min-h-11 items-center gap-1.5 rounded-2xl border border-line bg-white pl-3 pr-1 text-sm text-ink-2">
      <span className="whitespace-nowrap">Voice in</span>
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value as SpokenLanguage)}
        aria-label="Language of voice notes"
        className="min-h-9 rounded-xl bg-transparent px-1 font-medium text-ink outline-none"
      >
        <option value="auto">Auto</option>
        <option value="hi">Hindi</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}

/** Record a voice note in the browser. The recording becomes a file like any attached voice note. */
export function Recorder({
  onAudio,
  disabled,
  onError,
}: {
  onAudio: (file: File) => void;
  disabled?: boolean;
  onError: (message: string) => void;
}) {
  // Drawn in the server HTML (every current browser can record), so it's there with the other
  // buttons from the first paint, not only once the page's script has loaded: on a slow first visit
  // it was missing for a while. A browser that can't record (or a page not on https) drops it then.
  const supported = useSyncExternalStore(
    () => () => {},
    () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia,
    () => true,
  );
  const [secs, setSecs] = useState<number | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
      rec.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  if (!supported) return null;

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (rec.current?.state === "recording") rec.current.stop();
  };

  const start = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onError("The microphone is blocked. Allow it in the browser, or attach a voice note instead.");
      return;
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
    const r = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const began = Date.now();
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setSecs(null);
      const type = (r.mimeType || "audio/webm").split(";")[0];
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      const length = formatTime((Date.now() - began) / 1000).replace(":", "m") + "s";
      if (chunks.length) onAudio(new File(chunks, `Voice note ${length}.${ext}`, { type }));
    };
    rec.current = r;
    r.start(1000);
    setSecs(0);
    timer.current = setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSecs(s);
      if (s >= MAX_RECORD_SECONDS) stop();
    }, 250);
  };

  const recording = secs !== null;
  return (
    <button
      type="button"
      onClick={recording ? stop : start}
      disabled={disabled && !recording}
      aria-label={recording ? "Stop recording" : "Record a voice note"}
      className={`flex min-h-11 items-center gap-2 rounded-2xl border px-4 text-sm font-medium transition-colors disabled:opacity-50 ${
        recording ? "border-red-400 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200" : "border-line bg-white hover:border-ink"
      }`}
    >
      {recording ? (
        <>
          <span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
          Stop · <span className="font-mono tabular-nums">{formatTime(secs)}</span>
        </>
      ) : (
        <>
          <MicIcon className="h-4 w-4" />
          Record
        </>
      )}
    </button>
  );
}
