"use client";

import { useCallback, useEffect, useState } from "react";
import { MAX_TOTAL_CHARS } from "@/lib/ai/schema";
import { buildAnalysis, type AiResult } from "@/lib/engine/analyze";
import { buildBrief } from "@/lib/engine/brief";
import { maskText } from "@/lib/engine/mask";
import type { SourceDoc } from "@/lib/engine/types";
import { deleteDraft, listDrafts, saveDraft, type Draft } from "@/lib/drafts";
import { extractFile, kindOf, MAX_FILES } from "@/lib/extract";
import { ConfirmView } from "./ConfirmView";
import { Header } from "./Header";
import { InputView, type FileEntry } from "./InputView";
import { ReviewView } from "./ReviewView";

type View = "input" | "confirm" | "analyzing" | "review";

const uid = () => Math.random().toString(36).slice(2, 10);

function titleFor(sources: SourceDoc[]): string {
  const first = sources.find((s) => s.text.trim());
  if (!first) return "Untitled request";
  const t = first.text.trim().replace(/\s+/g, " ");
  return t.length > 60 ? `${t.slice(0, 57)}…` : t;
}

export default function App() {
  const [view, setView] = useState<View>("input");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [pending, setPending] = useState<SourceDoc[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    listDrafts().then(setDrafts);
  }, []);

  const addFiles = useCallback(
    (incoming: File[]) => {
      setError(undefined);
      const room = MAX_FILES - files.length;
      if (incoming.length > room) setError(`You can attach up to ${MAX_FILES} files per request.`);
      for (const file of incoming.slice(0, Math.max(0, room))) {
        const id = uid();
        setFiles((fs) => [...fs, { id, name: file.name, kind: kindOf(file), status: "reading", message: "Reading…" }]);
        extractFile(file, id, (message) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, message } : f))))
          .then((source) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, status: "ready", source, message: undefined } : f))))
          .catch((e: unknown) =>
            setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, status: "error", message: e instanceof Error ? e.message : "Could not read this file" } : f))),
          );
      }
    },
    [files.length],
  );

  const analyze = useCallback(async (sources: SourceDoc[]) => {
    setView("analyzing");
    let maskMap: Record<string, string> = {};
    const masked = sources.map((s) => {
      const m = maskText(s.text, maskMap);
      maskMap = m.map;
      return { id: s.id, name: s.name, text: m.text };
    });

    let ai: AiResult | null = null;
    let note: string | undefined;
    try {
      const res = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sources: masked }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.result) ai = data.result as AiResult;
      else note = data.message || "AI unavailable. Read by rules only.";
    } catch {
      note = "You seem to be offline. Read by rules only.";
    }

    const analysis = buildAnalysis(sources, ai, maskMap, note);
    const now = Date.now();
    const d: Draft = {
      id: uid(),
      title: titleFor(sources),
      createdAt: now,
      updatedAt: now,
      sources,
      analysis,
      brief: buildBrief(analysis),
      questions: analysis.questions,
    };
    setDraft(d);
    setView("review");
    await saveDraft(d);
    setDrafts(await listDrafts());
  }, []);

  const submit = () => {
    setError(undefined);
    const sources: SourceDoc[] = [];
    if (text.trim()) sources.push({ id: "typed", name: "Typed message", kind: "text", text: text.trim() });
    const fileSources = files.filter((f) => f.status === "ready" && f.source).map((f) => f.source!);
    sources.push(...fileSources);
    if (sources.length === 0) return;
    if (fileSources.length > 0) {
      setPending(sources);
      setView("confirm");
    } else {
      analyze(sources);
    }
  };

  const goHome = () => {
    setView("input");
    setDraft(null);
  };

  const updateDraft = (d: Draft) => {
    setDraft(d);
    saveDraft(d).then(() => listDrafts().then(setDrafts));
  };

  return (
    <div className="min-h-screen">
      <Header onHome={goHome} />
      {view === "input" && (
        <InputView
          text={text}
          setText={setText}
          files={files}
          onAddFiles={addFiles}
          onRemoveFile={(id) => setFiles((fs) => fs.filter((f) => f.id !== id))}
          onSubmit={submit}
          drafts={drafts}
          onOpenDraft={(d) => {
            setDraft(d);
            setView("review");
          }}
          onDeleteDraft={async (id) => {
            await deleteDraft(id);
            setDrafts(await listDrafts());
          }}
          error={error}
        />
      )}
      {view === "confirm" && (
        <ConfirmView
          sources={pending}
          totalLimit={MAX_TOTAL_CHARS}
          onChange={(id, t) => setPending((ps) => ps.map((p) => (p.id === id ? { ...p, text: t, pages: t === p.text ? p.pages : undefined } : p)))}
          onBack={() => setView("input")}
          onContinue={() => analyze(pending.filter((p) => p.text.trim()))}
        />
      )}
      {view === "analyzing" && <Analyzing />}
      {view === "review" && draft && (
        <ReviewView
          draft={draft}
          onChange={updateDraft}
          onNew={() => {
            setText("");
            setFiles([]);
            goHome();
          }}
        />
      )}
    </div>
  );
}

function Analyzing() {
  const steps = ["Masking phone numbers and emails", "Reading every line", "Checking every quote against the request", "Listing what is missing"];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, steps.length - 1)), 1100);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-6 px-6 py-24 text-center" aria-live="polite">
      <div className="h-14 w-14 animate-spin rounded-full border-4 border-line border-t-ink" />
      <h1 className="font-display text-3xl font-bold tracking-tight">Reviewing the request</h1>
      <ul className="flex flex-col gap-2 text-left">
        {steps.map((s, k) => (
          <li key={s} className={`flex items-center gap-2 text-[15px] ${k <= i ? "text-ink" : "text-ink-3"}`}>
            <span className={`h-2 w-2 rounded-full ${k < i ? "bg-ok" : k === i ? "bg-lime ring-2 ring-ink" : "bg-line"}`} />
            {s}
          </li>
        ))}
      </ul>
    </main>
  );
}
