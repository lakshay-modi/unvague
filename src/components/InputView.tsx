"use client";

import { AnimatePresence, motion, useInView } from "motion/react";
import { countsOf, pointsOf } from "@/lib/engine/points";
import evalResults from "@/data/eval-results.json";
import {
  Problem,
  Proof,
  SectionHead,
  UnderTheHood,
  VagueStrip,
  WhoFor,
} from "./Sections";
import { useEffect, useRef, useState } from "react";
import type { Draft } from "@/lib/drafts";
import { ACCEPT, MAX_FILES } from "@/lib/extract";
import { cleanWhatsApp } from "@/lib/whatsapp";
import { Hero, HeroBackdrop } from "./Hero";
import { Intro } from "./Intro";
import { readSpoken, Recorder, SpokenLanguagePicker } from "./Recorder";
import type { SpokenLanguage } from "@/lib/extract";
import { EXAMPLES as SAMPLES } from "@/lib/examples";
import type { SourceDoc, SourceKind } from "@/lib/engine/types";
import {
  ArrowIcon,
  ChatIcon,
  CheckIcon,
  FileIcon,
  ImageIcon,
  LockIcon,
  MicIcon,
  PaperclipIcon,
  ReceiptIcon,
  TrashIcon,
  XIcon,
} from "./icons";

export interface FileEntry {
  id: string;
  name: string;
  kind: SourceKind | null;
  status: "reading" | "ready" | "error";
  message?: string;
  source?: SourceDoc;
  /** Name, size and date, to spot the same file picked twice. */
  sig?: string;
  /** The language a voice note was last read in, when the user chose it with Retry or Try Hindi. */
  triedIn?: SpokenLanguage;
}

export const MAX_TEXT = 6000;



export function InputView(props: {
  text: string;
  setText: (t: string) => void;
  files: FileEntry[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (id: string) => void;
  /** Reads a voice note again, in the language given. */
  onRetryFile?: (id: string, language: SpokenLanguage) => void;
  onSubmit: (textOverride?: string) => void;
  drafts: Draft[];
  /** False until saved drafts have been read: nothing shows in their place before then. */
  draftsRead?: boolean;
  onOpenDraft: (d: Draft) => void;
  onDeleteDraft: (id: string) => void;
  onLoadSamples: () => Promise<void>;
  /** A message about what was typed; it shows only while that text is unchanged. */
  error?: { message: string; text: string };
  /** The request was edited after its review: replace that review, or keep both? */
  changed?: { title: string; onReplace: () => void; onKeepBoth: () => void; onCancel: () => void } | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const typing = useRef<{
    timer: ReturnType<typeof setInterval>;
    target: string;
  } | null>(null);
  const [drag, setDrag] = useState(false);
  const [note, setNoteState] = useState<{ text: string; mic?: boolean } | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setNote = (text: string | null, mic = false) => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
    setNoteState(text ? { text, mic } : null);
    // A blocked microphone is told once, then gets out of the way.
    if (text && mic) noteTimer.current = setTimeout(() => setNoteState(null), 8000);
  };
  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
  }, []);
  // Failed files are shown so the user knows, but don't count toward the limit.
  const counted = props.files.filter((f) => f.status !== "error").length;
  const shownError = props.error && props.error.text === props.text ? props.error.message : undefined;
  // An alert about the request puts the cursor in the request box, so typing goes straight there.
  useEffect(() => {
    if (props.error) areaRef.current?.focus({ preventScroll: true });
  }, [props.error]);
  const addFiles = (fs: File[]) => {
    setNote(null);
    props.onAddFiles(fs);
  };
  const [picked, setPicked] = useState<number | null>(() => {
    const i = SAMPLES.findIndex((s) => s.text === props.text);
    return i >= 0 ? i : null;
  });
  const reading = props.files.some((f) => f.status === "reading");
  const hasInput =
    props.text.trim().length > 0 ||
    props.files.some((f) => f.status === "ready");
  const { setText } = props;

  const stopTyping = () => {
    if (typing.current) clearInterval(typing.current.timer);
    typing.current = null;
  };
  useEffect(() => stopTyping, []);

  const pick = (i: number) => {
    stopTyping();
    setNote(null);
    setPicked(i);
    const target = SAMPLES[i].text;
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    let n = 0;
    const step = Math.max(2, Math.ceil(target.length / 45));
    setText("");
    const timer = setInterval(() => {
      n = Math.min(target.length, n + step);
      setText(target.slice(0, n));
      if (n >= target.length) {
        stopTyping();
        areaRef.current?.focus({ preventScroll: true });
      }
    }, 16);
    typing.current = { timer, target };
  };

  const submit = () => {
    setNote(null);
    if (typing.current) {
      const t = typing.current.target;
      stopTyping();
      setText(t);
      props.onSubmit(t);
    } else props.onSubmit();
  };

  return (
    <main className="relative">
      <a
        href="#req"
        className="sr-only z-50 rounded-xl bg-ink px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
      >
        Skip to the request box
      </a>
      <Intro />
      <HeroBackdrop />
      <Hero
        onTry={() => {
          cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          setTimeout(() => areaRef.current?.focus({ preventScroll: true }), 500);
        }}
        onSample={() => pick(3)}
      />

      {/* Rendered complete on first paint: no script-driven fade, so the box never waits. */}
      <section className="mx-auto flex max-w-4xl flex-col items-center gap-6 px-5 pt-4 sm:px-8">

        {/* ---------- Input card ---------- */}
        <div className="glow-ring rise mt-2 w-full [--d:200ms]">
          <span aria-hidden className="glow-spin" />
        <section
          ref={cardRef}
          className={`relative w-full scroll-mt-24 overflow-hidden rounded-[30px] border bg-white transition-[border-color,box-shadow] ${
            drag ? "border-violet ring-4 ring-violet/15" : "border-transparent"
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            addFiles(Array.from(e.dataTransfer.files));
          }}
        >
          <div className="flex flex-col gap-3 border-b border-line-2 px-4 pb-4 pt-4 sm:px-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">
                Try an example
              </span>
              <span className="hidden text-xs text-ink-3 sm:inline">
                or paste your own below
              </span>
            </div>
            <div
              className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 [mask-image:linear-gradient(90deg,#000_85%,transparent)] sm:mx-0 sm:flex-wrap sm:px-0 sm:[mask-image:none]"
              role="group"
              aria-label="Example requests"
            >
              {SAMPLES.map((s, i) => {
                const on = picked === i;
                return (
                  <motion.button
                    key={s.label}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => pick(i)}
                    aria-pressed={on}
                    className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors duration-200 ${
                      on
                        ? "shadow-pop border-ink bg-ink text-white"
                        : "border-line bg-white text-ink hover:border-ink hover:bg-ink hover:text-white"
                    }`}
                  >
                    {on && <CheckIcon className="h-3.5 w-3.5 shrink-0 text-lime" />}
                    {s.label}
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div className="px-4 pt-4 sm:px-5">
            <div className="group/box rounded-[22px] border-2 border-[#f1e3a6] dark:border-[#4a3d12] bg-[#fffbea] dark:bg-[#1d1809] transition-[border-color,background-color,box-shadow] focus-within:border-[#e3c65a] focus-within:bg-[#fff8db] dark:focus-within:bg-[#231d0a] focus-within:shadow-[0_0_0_5px_rgba(255,214,107,0.25)]">
              <div className="flex items-center justify-between px-5 pt-3.5">
                <label
                  htmlFor="req"
                  className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#7a5d00] dark:text-[#f0c94a]"
                >
                  <span className="h-2 w-2 rounded-full bg-[#e3a008] transition-transform group-focus-within/box:scale-125" />
                  Client request
                </label>
                <span
                  className={`font-mono text-xs ${props.text.length > MAX_TEXT * 0.9 ? "text-warn" : "text-[#6b5a1e] dark:text-[#c9b46a]"}`}
                >
                  {props.text.length} / {MAX_TEXT}
                </span>
              </div>
              <textarea
                id="req"
                ref={areaRef}
                value={props.text}
                maxLength={MAX_TEXT}
                // Moving on to type clears a note about the microphone.
                onFocus={() => {
                  if (note?.mic) setNote(null);
                }}
                onChange={(e) => {
                  stopTyping();
                  setNote(null);
                  props.setText(e.target.value);
                  setPicked(null);
                }}
                onPaste={(e) => {
                  // Long chats would be cut at the box limit: attach them as a text file instead.
                  let pasted = e.clipboardData.getData("text/plain");
                  // A WhatsApp chat: keep the messages, drop timestamps, names and system lines.
                  const chat = cleanWhatsApp(pasted);
                  if (chat) {
                    e.preventDefault();
                    stopTyping();
                    pasted = chat.text;
                    const el = e.currentTarget;
                    const next = props.text.slice(0, el.selectionStart) + pasted + props.text.slice(el.selectionEnd);
                    if (next.length <= MAX_TEXT) {
                      props.setText(next);
                      setPicked(null);
                    } else if (counted < MAX_FILES) {
                      props.onAddFiles([new File([pasted], "WhatsApp chat.txt", { type: "text/plain" })]);
                    }
                    setNote(`WhatsApp chat cleaned: kept ${chat.messages} messages, removed timestamps, names and system lines.`);
                    return;
                  }
                  const el = e.currentTarget;
                  const after =
                    props.text.length -
                    (el.selectionEnd - el.selectionStart) +
                    pasted.length;
                  if (after <= MAX_TEXT || counted >= MAX_FILES)
                    return;
                  e.preventDefault();
                  stopTyping();
                  const n =
                    props.files.filter((f) => f.name.startsWith("Pasted text"))
                      .length + 1;
                  props.onAddFiles([
                    new File([pasted], `Pasted text ${n}.txt`, {
                      type: "text/plain",
                    }),
                  ]);
                  setNote(
                    `That paste was longer than ${MAX_TEXT.toLocaleString("en-IN")} characters, so it was added as a text file. Nothing was cut off.`,
                  );
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    (e.metaKey || e.ctrlKey) &&
                    hasInput &&
                    !reading
                  )
                    submit();
                }}
                placeholder="Paste a client message, email or WhatsApp chat… or drop screenshots, PDFs, Word files and voice notes here."
                className="block min-h-[160px] w-full resize-y bg-transparent px-5 pb-4 pt-2 text-lg leading-relaxed text-ink caret-[#b07d00] outline-none placeholder:text-[#9a8a55] dark:placeholder:text-[#9a8f6a] focus-visible:outline-none sm:text-xl"
              />
              {(note || props.text.length >= MAX_TEXT) && (
                <p
                  role="status"
                  className="mx-5 mb-4 rounded-xl bg-warn-bg px-3 py-2 text-sm text-warn"
                >
                  {note?.text ??
                    `The box holds ${MAX_TEXT.toLocaleString("en-IN")} characters. For longer chats, save them as a .txt file and attach it.`}
                </p>
              )}
            </div>
          </div>

          {props.files.length > 0 && (
              <ul className="flex flex-wrap gap-2 px-5 pt-3">
                {props.files.map((f) => (
                  <li
                    key={f.id}
                    className={`relative flex max-w-full items-center gap-2 overflow-hidden rounded-2xl border px-3 py-2 text-sm ${
                      f.status === "error"
                        ? "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                        : "border-line bg-paper"
                    }`}
                  >
                    {f.status === "reading" && (
                      <span
                        aria-hidden
                        className="absolute inset-y-0 left-0 w-1/3 animate-pulse bg-lime/40"
                      />
                    )}
                    <span className="relative flex flex-wrap items-center gap-2">
                      {f.kind === "image" ? (
                        <ImageIcon className="h-4 w-4 shrink-0" />
                      ) : f.kind === "audio" ? (
                        <MicIcon className="h-4 w-4 shrink-0" />
                      ) : (
                        <FileIcon className="h-4 w-4 shrink-0" />
                      )}
                      <span className="max-w-[180px] truncate font-medium">
                        {f.name}
                      </span>
                      <span className="text-xs text-ink-3">
                        {f.status === "reading"
                          ? f.message || "Reading…"
                          : f.status === "error"
                            ? f.message
                            : f.kind === "audio"
                              ? "transcribed"
                              : `${f.source?.text.length ?? 0} chars`}
                      </span>
                      {f.status === "ready" && (
                        <CheckIcon className="h-3.5 w-3.5 text-ok" />
                      )}
                      {/* A voice note that couldn't be understood: try again, or as Hindi. */}
                      {f.status === "error" && f.kind === "audio" && props.onRetryFile && (
                        <span className="flex gap-1">
                          <button type="button" onClick={() => props.onRetryFile!(f.id, f.triedIn ?? readSpoken())} className="min-h-8 rounded-full border border-current px-3 text-xs font-semibold">
                            Retry
                          </button>
                          {(f.triedIn ?? readSpoken()) !== "hi" && (
                            <button type="button" onClick={() => props.onRetryFile!(f.id, "hi")} className="min-h-8 rounded-full border border-current px-3 text-xs font-semibold">
                              Try Hindi
                            </button>
                          )}
                        </span>
                      )}
                    </span>
                    <button
                      onClick={() => {
                        setNote(null);
                        props.onRemoveFile(f.id);
                      }}
                      aria-label={`Remove ${f.name}`}
                      className="relative rounded-full p-1 hover:bg-line"
                    >
                      <XIcon className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
              <button
                onClick={() => inputRef.current?.click()}
                disabled={counted >= MAX_FILES}
                className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-white px-4 text-sm font-medium transition-colors hover:border-ink disabled:opacity-50"
              >
                <PaperclipIcon className="h-4 w-4" />
                Attach files
              </button>
              <Recorder
                onAudio={(f) => addFiles([f])}
                onError={(m) => setNote(m, true)}
                disabled={counted >= MAX_FILES}
              />
              <SpokenLanguagePicker />
              <span className="text-xs text-ink-3">
                Screenshots, PDF, Word, .txt, voice notes ·{" "}
                {counted}/{MAX_FILES}
              </span>
            </div>
            <motion.button
              whileTap={hasInput ? { scale: 0.97 } : undefined}
              onClick={submit}
              disabled={!hasInput || reading}
              className="group flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl bg-ink px-6 text-base font-semibold text-white transition-[opacity,transform] hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:translate-y-0 sm:w-auto"
            >
              {reading ? "Reading files…" : "Review request"}
              {!reading && (
                <kbd className="hidden rounded-md border border-white/25 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white/70 lg:inline">
                  Ctrl ↵
                </kbd>
              )}
              <ArrowIcon className="h-[18px] w-[18px] text-lime transition-transform group-hover:translate-x-0.5" />
            </motion.button>
          </div>
        </section>
        </div>

        {/* No exit animation: the alert is gone on the first change to the request, not after a fade. */}
        {shownError && (
          <p
            role="alert"
            className="toast-in w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
          >
            {shownError}
          </p>
        )}

        {props.changed && (
          <div role="alertdialog" aria-labelledby="changed-title" aria-describedby="changed-body" className="toast-in w-full rounded-2xl border border-warn/40 bg-warn-bg px-4 py-3 text-sm text-ink">
            <p id="changed-title" className="font-semibold">You changed this request after reviewing it</p>
            <p id="changed-body" className="mt-1 text-ink-2">
              Reviewing it again replaces the brief, questions and plan saved for “{props.changed.title}”. To keep them, review the changed text as a new request.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={props.changed.onReplace} className="min-h-10 rounded-xl bg-ink px-4 font-semibold text-white">
                Replace the earlier review
              </button>
              <button type="button" onClick={props.changed.onKeepBoth} className="min-h-10 rounded-xl border border-line bg-white px-4 font-semibold text-ink">
                Review as a new request
              </button>
              <button type="button" onClick={props.changed.onCancel} className="min-h-10 rounded-xl px-3 font-medium text-ink-2 hover:bg-white">
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="rise w-full [--d:260ms]">
          <details className="group w-full text-sm text-ink-2">
            <summary className="mx-auto flex w-fit cursor-pointer list-none flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full px-3 py-2 text-center hover:bg-white">
              <LockIcon className="h-4 w-4 text-ok" />
              Emails, phone numbers and UPI IDs are masked before the AI sees
              anything.
              <span className="font-medium text-ink underline underline-offset-2">
                What happens to my text?
              </span>
            </summary>
            <ul className="mx-auto mt-3 flex max-w-2xl list-disc flex-col gap-1.5 rounded-2xl border border-line bg-white px-5 py-4 pl-9 leading-relaxed">
              <li>
                Files are read inside your browser, with on-device OCR for
                screenshots. The files never leave this device; only their
                masked text is analysed.
              </li>
              <li>
                The masked text goes to an AI model on Groq’s free tier
                (fallback: Cloudflare Workers AI). Unvague stores nothing on a
                server and logs none of your text.
              </li>
              <li>
                Drafts are saved only in this browser. Clearing site data
                deletes them.
              </li>
              <li>
                If the AI is unavailable, built-in rules still produce a review,
                and the screen says so.
              </li>
              <li>
                <a
                  href="/how"
                  className="font-medium text-ink underline underline-offset-2"
                >
                  How it works, accuracy and limits
                </a>
              </li>
              <li>
                <a
                  href="/trust"
                  className="font-medium text-ink underline underline-offset-2"
                >
                  Privacy, security and terms
                </a>
              </li>
            </ul>
          </details>
        </div>

      </section>

      {props.draftsRead === false ? null : props.drafts.length > 0 ? (
        <Drafts
          drafts={props.drafts}
          onOpen={props.onOpenDraft}
          onDelete={props.onDeleteDraft}
        />
      ) : (
        <SampleWorkspace onLoad={props.onLoadSamples} />
      )}

      {/* Below the request box: drawn only as it nears the screen (see .home-below in globals.css). */}
      <div className="home-below">
        <Problem />
        <VagueStrip />
        <Steps />
        <LiveDemo onTry={() => pick(0)} />
        <UnderTheHood />
        <Proof />
        <WhoFor />
        <Faq />
        <ClosingBand
          onStart={() => {
            cardRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
            setTimeout(
              () => areaRef.current?.focus({ preventScroll: true }),
              500,
            );
          }}
        />
      </div>
    </main>
  );
}

/* ---------------- Drafts ---------------- */

function Drafts({
  drafts,
  onOpen,
  onDelete,
}: {
  drafts: Draft[];
  onOpen: (d: Draft) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <section className="mx-auto mt-10 max-w-4xl px-5 sm:px-8">
      <h2 className="mb-3 font-display text-xl font-bold tracking-tight">
        Pick up where you left off
      </h2>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <AnimatePresence initial={false}>
          {drafts.slice(0, 10).map((d) => {
            const pct = countsOf(pointsOf(d.analysis)).pct;
            return (
              <motion.li
                layout
                key={d.id}
                exit={{ opacity: 0, scale: 0.96 }}
                className="group flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-white p-3 transition-colors hover:border-ink"
              >
                <button
                  onClick={() => onOpen(d)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    // One badge style for every draft: green once mostly clear, amber until then (a dark badge
                    // for low scores made the newest draft look highlighted).
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold ${pct >= 80 ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}
                  >
                    {pct}%
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {d.title}
                    </span>
                    <span className="block text-xs text-ink-3">
                      {new Date(d.updatedAt).toLocaleString(undefined, {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </span>
                </button>
                <button
                  onClick={() => onDelete(d.id)}
                  aria-label={`Delete draft ${d.title}`}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-3 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </section>
  );
}

/* ---------------- How it works ---------------- */

function Steps() {
  return (
    <section className="mx-auto mt-24 max-w-5xl px-5 sm:px-8">
      <SectionHead
        n="02"
        kicker="How it works"
        center
        title="From a vague message to a clear plan in three steps"
      />
      <div className="grid gap-4 md:grid-cols-3">
        <StepCard
          n="1"
          title="Paste anything"
          body="A WhatsApp chat, an email, a voice note, screenshots, a PDF or a Word file. English or Hinglish."
        >
          <div className="flex flex-wrap gap-1.5">
            {["WhatsApp chat", "Screenshot", "PDF", "Word", "Hinglish"].map(
              (t) => (
                <motion.span
                  key={t}
                  className="reveal rounded-lg border border-line bg-paper px-2.5 py-1 text-[13px]"
                >
                  {t}
                </motion.span>
              ),
            )}
          </div>
        </StepCard>
        <StepCard
          n="2"
          title="See what’s settled"
          body="Every point links to the client’s exact words. Vague words are flagged, and anything never mentioned is listed."
        >
          <p className="rounded-xl bg-paper px-3 py-2.5 text-[15px] leading-loose">
            Need a{" "}
            <span className="rounded bg-ok-mark px-1">website for my café</span>
            ,{" "}
            <span className="mark-unclear rounded bg-warn-mark px-1">
              quickly
            </span>
            .{" "}
            <span className="rounded border border-dashed border-[#b9bcc2] dark:border-[#3d3f46] px-1.5 text-[13px] text-ink-3">
              budget?
            </span>
          </p>
        </StepCard>
        <StepCard
          n="3"
          title="Send the questions"
          dark
          body="Gaps turn into a short, ranked list. Copy it for WhatsApp or email, or open WhatsApp directly."
        >
          <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-tr-sm bg-[#1f3b2c] px-3 py-2 text-[13px] leading-snug text-[#dff7e8]">
            1. By what exact date do you need it?
            <br />
            2. What budget range are you working with?
          </div>
        </StepCard>
      </div>
    </section>
  );
}

function StepCard({
  n,
  title,
  body,
  children,
  dark,
}: {
  n: string;
  title: string;
  body: string;
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <motion.div
      whileHover={{ y: -4 }}
      className={`reveal flex flex-col gap-3 rounded-[26px] p-6 ${dark ? "spot panel bg-ink text-white" : "spot border border-line bg-white"}`}
    >
      <span
        className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime font-display text-lg font-bold text-[#121212]"
      >
        {n}
      </span>
      <h3 className="font-display text-[22px] font-bold tracking-tight">
        {title}
      </h3>
      <p
        className={`text-[15px] leading-relaxed ${dark ? "text-[#d4d6db]" : "text-ink-2"}`}
      >
        {body}
      </p>
      <div className="mt-auto pt-2">{children}</div>
    </motion.div>
  );
}

/* ---------------- Animated preview ---------------- */

const DEMO_TEXT = [
  { t: "Hi! We need a " },
  { t: "modern", s: "u" },
  { t: " " },
  { t: "website for our café", s: "c" },
  { t: ", " },
  { t: "quickly", s: "u" },
  { t: ". Should have a " },
  { t: "menu", s: "c" },
  { t: " and " },
  { t: "online booking", s: "c" },
  { t: ". Keep it " },
  { t: "simple", s: "u" },
  { t: "." },
] as const;

const DEMO_METER = ["c", "u", "c", "m", "u", "m", "m", "u", "m"] as const;

function LiveDemo({ onTry }: { onTry: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-120px" });
  const [pct, setPct] = useState(0);

  useEffect(() => {
    if (!inView) return;
    let v = 0;
    const t = setInterval(() => {
      v = Math.min(22, v + 1);
      setPct(v);
      if (v >= 22) clearInterval(t);
    }, 45);
    return () => clearInterval(t);
  }, [inView]);

  let mark = 0;
  return (
    <section className="mx-auto mt-20 max-w-5xl px-5 sm:px-8">
      <div
        ref={ref}
        className="panel relative overflow-hidden rounded-[32px] bg-ink p-6 text-white sm:p-10"
      >
        <div
          aria-hidden
          className="glow-lime pointer-events-none absolute -right-40 -top-40 h-[420px] w-[420px] rounded-full opacity-40 blur-2xl"
        />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex flex-col gap-4">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[#b8bbc2]">
              03 — See it on a real message
            </span>
            <p className="text-[21px] leading-[1.8] sm:text-2xl sm:leading-[1.8]">
              {DEMO_TEXT.map((p, k) => {
                if (!("s" in p)) return <span key={k}>{p.t}</span>;
                const delay = 0.3 + mark++ * 0.22;
                return (
                  <motion.span
                    key={k}
                    initial={{ backgroundColor: "rgba(0,0,0,0)" }}
                    animate={
                      inView
                        ? {
                            backgroundColor:
                              p.s === "c"
                                ? "rgba(123,224,160,0.28)"
                                : "rgba(255,214,107,0.28)",
                          }
                        : {}
                    }
                    transition={{ delay, duration: 0.4 }}
                    className={`rounded-md px-0.5 ${p.s === "u" ? "underline decoration-[#ffd66b] decoration-wavy decoration-2 underline-offset-[7px]" : ""}`}
                  >
                    {p.t}
                  </motion.span>
                );
              })}
            </p>
            <button
              onClick={onTry}
              className="group mt-2 flex min-h-12 w-fit items-center gap-2 rounded-2xl bg-lime px-5 font-semibold text-ink transition-transform hover:-translate-y-px"
            >
              Try this message
              <ArrowIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>

          <div className="flex flex-col gap-4 rounded-3xl bg-[#1b1c20] p-5">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-6xl font-[750] leading-none tracking-[-0.04em] text-lime">
                {pct}%
              </span>
              <span className="text-[#d4d6db]">
                clear · 2 of 9 decisions settled
              </span>
            </div>
            <div className="flex h-3 gap-1">
              {DEMO_METER.map((s, k) => (
                <motion.span
                  key={k}
                  initial={{ scaleX: 0 }}
                  animate={inView ? { scaleX: 1 } : {}}
                  transition={{ delay: 0.4 + k * 0.06 }}
                  style={{ originX: 0 }}
                  className={`flex-1 rounded ${s === "c" ? "bg-[#7be0a0]" : s === "u" ? "bg-[#ffd66b]" : "border border-dashed border-[#6b6e75]"}`}
                />
              ))}
            </div>
            <ul className="flex flex-col gap-2 text-[15px]">
              {[
                ["“quickly”", "By what exact date do you need it?"],
                [
                  "“simple”",
                  "Do you mean the design, the number of pages, or the budget?",
                ],
                ["not mentioned", "What budget range are you working with?"],
              ].map(([from, q], k) => (
                <motion.li
                  key={q}
                  initial={{ x: 16 }}
                  animate={inView ? { x: 0 } : {}}
                  transition={{ delay: 1.6 + k * 0.18 }}
                  className="flex gap-3 rounded-2xl bg-[#25262b] p-3"
                >
                  <ChatIcon className="mt-0.5 h-4 w-4 shrink-0 text-lime" />
                  <span>
                    {q}
                    <span className="block font-mono text-xs text-[#9a9da5]">
                      from {from}
                    </span>
                  </span>
                </motion.li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */

const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: "Is it free?",
    a: "Yes. There is no sign-up and no payment. Unvague runs on free tiers, so you can use it for every client message you get.",
  },
  {
    q: "Do you store my client’s messages?",
    a: "No. Unvague has no database. Your drafts are saved only in your own browser, and the server keeps no copy or log of your text. Emails, phone numbers and UPI IDs are hidden before the text is sent to the AI for reading.",
  },
  {
    q: "Can I edit the brief?",
    a: "Yes, all of it. Click any field to change it, remove a quote that doesn’t apply, mark a point as confirmed or unclear, and edit or delete any question before you send it. Fields you change are marked “set by you”.",
  },
  {
    q: "Does it work on my phone?",
    a: "Yes. It works in your phone’s browser, nothing to install. You can attach screenshots of a chat straight from your gallery; they are read on your phone. When the questions are ready, one tap opens them in WhatsApp.",
  },
  {
    q: "Does it understand Hinglish?",
    a: `Yes. Messages like “10 din me chahiye” or “budget 15000 hai” are read as a deadline and a budget, and words like “jaldi” are flagged as unclear. On our held-out test messages, the built-in rules alone label ${evalResults.heldout.byLanguage.hinglish?.pct ?? 0}% of Hinglish decisions correctly. Festival deadlines like “Diwali se pehle” become a real date, pasted or exported WhatsApp chats are cleaned of timestamps and names automatically, and Hindi text in screenshots is read too.`,
  },
  {
    q: "How do I know the AI didn’t make something up?",
    a: "Every point comes with a quote, and code checks that quote against the original message, word for word. If the quote isn’t there, the point is dropped and the screen tells you how many were dropped. The brief is built only from points that passed this check.",
  },
  {
    q: "What happens if the AI is down?",
    a: "You still get a review. Unvague has built-in rules that find budgets, dates, platforms, vague words and missing decisions on their own. The screen tells you when only the rules were used.",
  },
];

function Faq() {
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const toggle = (i: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <section
      className="mx-auto mt-20 max-w-5xl px-5 sm:px-8"
      aria-labelledby="faq-title"
    >
      <SectionHead
        n="07"
        kicker="Questions"
        center
        title={<span id="faq-title">Before you paste your first message</span>}
        sub="Tap a question to see the answer."
      />
      {/* One column: questions read in order, and an opened answer never leaves a gap beside it. */}
      <ul className="reveal mx-auto flex max-w-3xl flex-col gap-3">
        {FAQS.map((f, i) => {
          const on = open.has(i);
          return (
            <motion.li
              layout
              key={f.q}
              transition={{ layout: { duration: 0.3, ease: [0.2, 0.8, 0.2, 1] } }}
              className={`overflow-hidden rounded-[22px] transition-colors duration-300 ${
                on
                  ? "panel shadow-pop bg-ink text-white dark:outline-2 dark:outline-lime/80"
                  : "border border-line bg-white hover:border-ink"
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(i)}
                aria-expanded={on}
                aria-controls={`faq-a-${i}`}
                className="flex min-h-[88px] w-full items-start gap-3 p-5 text-left"
              >
                <span
                  className={`mt-0.5 font-mono text-xs ${on ? "text-lime" : "text-ink-3"}`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="flex-1 font-display text-[19px] font-bold leading-snug tracking-tight">
                  {f.q}
                </span>
                <span
                  aria-hidden
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xl leading-none transition-[transform,background-color,color] duration-300 ${
                    on ? "rotate-45 bg-lime text-ink" : "bg-paper text-ink"
                  }`}
                >
                  +
                </span>
              </button>
              <AnimatePresence initial={false}>
                {on && (
                  <motion.div
                    id={`faq-a-${i}`}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
                  >
                    <p className="px-5 pb-5 pl-[52px] text-[15px] leading-relaxed text-[#d4d6db]">
                      {f.a}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------------- Closing band + sign-off ---------------- */

function ClosingBand({ onStart }: { onStart: () => void }) {
  return (
    <>
      <section className="mx-auto mt-20 max-w-5xl px-5 sm:px-8">
        <motion.div
          className="reveal relative isolate overflow-hidden rounded-[32px] bg-lime px-6 py-12 text-center sm:px-12 sm:py-16"
        >
          <div
            aria-hidden
            className="bg-grid absolute inset-0 -z-10 opacity-60"
          />
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="drift-a absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.7),transparent_65%)]" />
            <div className="drift-b absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-[radial-gradient(circle,rgba(124,110,255,0.28),transparent_65%)]" />
            <div className="grain absolute inset-0 opacity-60" />
            {[
              ["“ASAP”", "left-[6%] top-[18%] -rotate-6"],
              ["“modern”", "right-[7%] top-[14%] rotate-6"],
              ["“jaldi”", "left-[9%] bottom-[16%] rotate-3"],
              ["“premium”", "right-[8%] bottom-[20%] -rotate-3"],
            ].map(([w, pos], k) => (
              <span
                key={w}
                style={{ animationDelay: `${-k * 1.3}s` }}
                className={`float-y absolute hidden rounded-full border border-ink/15 bg-white/70 px-3 py-1.5 font-mono text-sm text-ink/70 line-through decoration-ink/40 shadow-card backdrop-blur md:block ${pos}`}
              >
                {w}
              </span>
            ))}
          </div>
          <h2 className="mx-auto max-w-2xl font-display text-[34px] font-[750] leading-[1.02] tracking-[-0.03em] sm:text-[56px]">
            Got a vague message sitting in your WhatsApp?
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-[17px] text-ink/75">
            Paste it. In a few seconds you’ll know what’s settled, what isn’t,
            and what to ask.
          </p>
          <button
            onClick={onStart}
            className="group shadow-pop mx-auto mt-8 flex min-h-14 items-center gap-2.5 rounded-2xl bg-ink px-8 text-lg font-semibold text-white transition-transform hover:-translate-y-0.5"
          >
            Start now
            <ArrowIcon className="h-5 w-5 text-lime transition-transform group-hover:translate-x-0.5" />
          </button>
        </motion.div>
      </section>
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-2 px-5 pb-12 pt-14 text-center sm:px-8">
        <span className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink">
            <ReceiptIcon className="h-4 w-4 text-lime" />
          </span>
          <span className="font-display text-xl font-bold tracking-tight">
            Unvague
          </span>
        </span>
        <span className="text-sm text-ink-3">
          Clear briefs. Zero guesswork.
        </span>
      </div>
    </>
  );
}

/* ---------------- Demo workspace ---------------- */

function SampleWorkspace({ onLoad }: { onLoad: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="mx-auto mt-10 max-w-4xl px-5 sm:px-8">
      <div className="flex flex-col items-start gap-4 rounded-[24px] border border-dashed border-[#b9bcc2] bg-white/60 p-6 dark:border-[#3d3f46] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">
            Just looking around?
          </h2>
          <p className="mt-1 max-w-md text-[15px] text-ink-2">
            Load 8 sample projects (a café, a gym app, Hinglish requests and
            more) and open any of them. Read by the built-in rules, saved only
            in this browser.
          </p>
        </div>
        <button
          onClick={async () => {
            setBusy(true);
            await onLoad();
            setBusy(false);
          }}
          disabled={busy}
          className="flex min-h-12 shrink-0 items-center gap-2 rounded-2xl bg-ink px-5 font-semibold text-white transition-transform hover:-translate-y-px disabled:opacity-60"
        >
          {busy ? "Loading…" : "Load sample projects"}
          <ArrowIcon className="h-4 w-4 text-lime" />
        </button>
      </div>
    </section>
  );
}
