"use client";

import { useRef, useState } from "react";
import type { Draft } from "@/lib/drafts";
import { ACCEPT, MAX_FILES } from "@/lib/extract";
import type { SourceDoc, SourceKind } from "@/lib/engine/types";
import { ArrowIcon, FileIcon, ImageIcon, LockIcon, PaperclipIcon, TrashIcon, XIcon } from "./icons";

export interface FileEntry {
  id: string;
  name: string;
  kind: SourceKind | null;
  status: "reading" | "ready" | "error";
  message?: string;
  source?: SourceDoc;
}

export const MAX_TEXT = 6000;

const SAMPLES = [
  { label: "Café website, “quickly”", text: "Hi! We need a modern website for our café, quickly. Should have a menu and online booking. Keep it simple." },
  { label: "Build a modern website quickly", text: "Build a modern website quickly." },
  { label: "Gym app, “ASAP”", text: "Need an app for my gym ASAP. Members should book classes and pay online. Make it look premium. Budget around ₹40,000." },
  { label: "Logo for a bakery", text: "Can you design a nice logo for my bakery Sweet Crumbs? Something clean and fresh, I need it by 20 December. We will provide the brand name and colours." },
];

export function InputView(props: {
  text: string;
  setText: (t: string) => void;
  files: FileEntry[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (id: string) => void;
  onSubmit: () => void;
  drafts: Draft[];
  onOpenDraft: (d: Draft) => void;
  onDeleteDraft: (id: string) => void;
  error?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const reading = props.files.some((f) => f.status === "reading");
  const hasInput = props.text.trim().length > 0 || props.files.some((f) => f.status === "ready");

  return (
    <main className="mx-auto flex max-w-4xl flex-col items-center gap-7 px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
      <div className="inline-flex items-center gap-2 rounded-full border border-line bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] text-ink-2">
        <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-semibold text-lime">Receipts</span>
        Every line in your brief quotes the client
      </div>
      <h1 className="text-center font-display text-[44px] font-[750] leading-[0.98] tracking-[-0.035em] sm:text-[72px]">
        Paste the request.
        <br />
        Get the brief.
        <br />
        <span className="rounded-2xl bg-lime px-3 [box-decoration-break:clone]">No guessing.</span>
      </h1>
      <p className="max-w-xl text-center text-[17px] leading-relaxed text-ink-2 sm:text-lg">
        Unvague reads what your client actually said, marks what is still unclear or missing, and writes the questions to send back.
      </p>

      <section
        className={`w-full overflow-hidden rounded-[28px] border bg-white shadow-[0_30px_80px_-40px_rgba(18,18,18,0.35)] ${drag ? "border-violet ring-4 ring-violet/15" : "border-line"}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          props.onAddFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <div className="flex items-center justify-between px-6 pt-5">
          <label htmlFor="req" className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">
            Client request
          </label>
          <span className="font-mono text-xs text-ink-3">
            {props.text.length} / {MAX_TEXT}
          </span>
        </div>
        <textarea
          id="req"
          value={props.text}
          maxLength={MAX_TEXT}
          onChange={(e) => {
            props.setText(e.target.value);
            setPicked(null);
          }}
          placeholder="Paste a client message, email or chat… or attach screenshots, PDFs and Word files below."
          className="block min-h-[170px] w-full resize-y bg-transparent px-6 pb-3 pt-2 text-lg leading-relaxed outline-none placeholder:text-ink-3 sm:text-xl"
        />

        {props.files.length > 0 && (
          <ul className="flex flex-wrap gap-2 px-5 pb-4">
            {props.files.map((f) => (
              <li
                key={f.id}
                className={`flex max-w-full items-center gap-2 rounded-2xl border px-3 py-2 text-sm ${f.status === "error" ? "border-red-300 bg-red-50 text-red-800" : "border-line bg-paper"}`}
              >
                {f.kind === "image" ? <ImageIcon className="h-4 w-4 shrink-0" /> : <FileIcon className="h-4 w-4 shrink-0" />}
                <span className="max-w-[180px] truncate font-medium">{f.name}</span>
                <span className="text-xs text-ink-3">
                  {f.status === "reading" ? f.message || "Reading…" : f.status === "error" ? f.message : `${f.source?.text.length ?? 0} chars`}
                </span>
                <button onClick={() => props.onRemoveFile(f.id)} aria-label={`Remove ${f.name}`} className="rounded-full p-1 hover:bg-line">
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-2 bg-[#fafaf8] px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                props.onAddFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            <button
              onClick={() => inputRef.current?.click()}
              disabled={props.files.length >= MAX_FILES}
              className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-white px-4 text-sm font-medium disabled:opacity-50"
            >
              <PaperclipIcon className="h-4 w-4" />
              Attach files
            </button>
            <span className="text-xs text-ink-3">
              Up to {MAX_FILES}: screenshots, PDF, Word, .txt · {props.files.length}/{MAX_FILES}
            </span>
          </div>
          <button
            onClick={props.onSubmit}
            disabled={!hasInput || reading}
            className="flex min-h-[52px] items-center gap-2.5 rounded-2xl bg-ink px-6 text-base font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
          >
            {reading ? "Reading files…" : "Review request"}
            <ArrowIcon className="h-[18px] w-[18px] text-lime" />
          </button>
        </div>
      </section>

      <details className="w-full rounded-2xl border border-line bg-white px-5 py-3 text-sm text-ink-2">
        <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 font-medium text-ink">
          <LockIcon className="h-4 w-4 text-ok" /> What happens to this text?
          <span className="ml-auto text-xs font-normal text-ink-3">tap to read</span>
        </summary>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 leading-relaxed">
          <li>Files are read inside your browser. Screenshots are read with on-device OCR. The files themselves never leave this device; only their text, masked, is analysed.</li>
          <li>Before anything goes to the AI, emails, phone numbers and UPI IDs are swapped for placeholders like [EMAIL_1]. Only that masked text is sent.</li>
          <li>The AI service runs on the free tier of Groq (fallback: Cloudflare Workers AI). Unvague stores nothing on a server and keeps no logs of your text.</li>
          <li>Drafts are saved only in this browser (IndexedDB). Clearing site data deletes them.</li>
          <li>If the AI is unavailable, the built-in rules still produce a review, and you’ll see a note saying so.</li>
        </ul>
        <a href="/how" className="mt-2 inline-block font-medium text-ink underline underline-offset-2">
          How it works and its limits
        </a>
      </details>

      {props.error && <p className="w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{props.error}</p>}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="mr-1 text-sm text-ink-3">Try one:</span>
        {SAMPLES.map((s, i) => (
          <button
            key={s.label}
            onClick={() => {
              props.setText(s.text);
              setPicked(i);
            }}
            className={`min-h-10 rounded-full border px-4 text-sm ${picked === i ? "border-ink bg-ink text-white" : "border-line bg-white"}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="mt-2 grid w-full gap-4 md:grid-cols-3">
        <Tile n="01" title="A receipt for every line" body="Each point quotes the client’s exact words. If a quote can’t be found in the request, it’s thrown out.">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-[#c9cbc4] bg-paper px-3 py-2.5">
            <span className="font-mono text-[13px]">“website for our café”</span>
            <span className="rounded-lg bg-ok-bg px-2 py-0.5 text-xs font-semibold text-ok">Confirmed</span>
          </div>
        </Tile>
        <Tile n="02" title="Gaps become questions" body="Vague words and missing decisions turn into a short, prioritised list you can send on WhatsApp or email.">
          <div className="flex flex-wrap gap-1.5 text-[13px]">
            <span className="rounded-lg bg-warn-bg px-2 py-0.5 font-mono text-warn">“quickly”</span>
            <span className="rounded-lg border border-dashed border-[#b9bcc2] px-2 py-0.5">Budget?</span>
            <span className="rounded-lg border border-dashed border-[#b9bcc2] px-2 py-0.5">Pages?</span>
          </div>
        </Tile>
        <Tile n="03" title="Nothing leaves unmasked" dark body="Phone numbers, emails and UPI IDs are hidden before the AI sees the text. Drafts stay on your device.">
          <span className="w-fit rounded-lg bg-[#2a2b2f] px-2 py-1 font-mono text-[13px] text-lime">call me on [PHONE_1]</span>
        </Tile>
      </div>

      {props.drafts.length > 0 && (
        <section className="w-full">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">Your drafts (saved on this device)</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {props.drafts.slice(0, 6).map((d) => (
              <li key={d.id} className="flex items-center gap-2 rounded-2xl border border-line bg-white p-3">
                <button onClick={() => props.onOpenDraft(d)} className="min-w-0 flex-1 text-left">
                  <div className="truncate font-medium">{d.title}</div>
                  <div className="text-xs text-ink-3">
                    {new Date(d.updatedAt).toLocaleString()} · {Math.round((d.analysis.clarity.settled / d.analysis.clarity.total) * 100)}% clear
                  </div>
                </button>
                <button onClick={() => props.onDeleteDraft(d.id)} aria-label={`Delete draft ${d.title}`} className="rounded-xl p-2 text-ink-3 hover:bg-paper hover:text-ink">
                  <TrashIcon className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-center text-[13px] text-ink-3">Drafts stay on your device · You review everything before anything reaches a client</p>
    </main>
  );
}

function Tile({ n, title, body, children, dark }: { n: string; title: string; body: string; children: React.ReactNode; dark?: boolean }) {
  return (
    <div className={`flex flex-col gap-3 rounded-3xl p-5 ${dark ? "bg-ink text-white" : "border border-line bg-white"}`}>
      <div className={`font-mono text-xs ${dark ? "text-[#b8bbc2]" : "text-ink-3"}`}>{n}</div>
      <div className="font-display text-xl font-bold tracking-tight">{title}</div>
      <div className={`text-[15px] leading-relaxed ${dark ? "text-[#d4d6db]" : "text-ink-2"}`}>{body}</div>
      <div className="mt-auto">{children}</div>
    </div>
  );
}
