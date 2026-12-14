"use client";

import { MotionConfig, motion } from "motion/react";
import { notARequest } from "@/lib/engine/intent";
import type { RequestPart } from "@/lib/engine/requests";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { AiResult } from "@/lib/engine/analyze";
import { MAX_TOTAL_CHARS } from "@/lib/limits";
import type { SourceDoc } from "@/lib/engine/types";
import {
  deleteDraft,
  distinctTitle,
  ENGINE_VERSION,
  listDrafts,
  likeness,
  loadDraft,
  requestKey,
  sameRequest,
  saveDraft,
  type Draft,
} from "@/lib/drafts";
import { chatSender, stripChatStamps } from "@/lib/whatsapp";
import { extractFile, kindOf, MAX_FILES, type SpokenLanguage } from "@/lib/extract";
import { nearSame } from "@/lib/similar";
import { Header } from "./Header";
import { InputView, type FileEntry } from "./InputView";
import { readSpoken } from "./Recorder";

// Loaded only when needed, so the home page stays light.
const loadReview = () => import("./ReviewView");
const loadConfirm = () => import("./ConfirmView");
const loadEngine = () =>
  Promise.all([
    import("@/lib/engine/analyze"),
    import("@/lib/engine/brief"),
    import("@/lib/engine/mask"),
    import("@/lib/engine/requests"),
  ]);
/** The other jobs one budget is shared with, by title: "₹25,000 shared with Instagram posts for the gym". */
const budgetSharedWith = (part: RequestPart, all: RequestPart[]) => (part.sharedKeys?.includes("budget") ? all.filter((p) => p !== part).map((p) => p.label) : undefined);
const ReviewView = dynamic(() => loadReview().then((m) => m.ReviewView));
const ConfirmView = dynamic(() => loadConfirm().then((m) => m.ConfirmView));
const RequestChooser = dynamic(() => import("./RequestChooser").then((m) => m.RequestChooser));

type View = "input" | "confirm" | "choose" | "analyzing" | "review";

/** Same file picked twice: same name, size and date. */
const sigOf = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
const flat = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();

const uid = () => Math.random().toString(36).slice(2, 10);


const AI_TIMEOUT_MS = 25_000;

export default function App() {
  const [view, setView] = useState<View>("input");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [pending, setPending] = useState<SourceDoc[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  // Until saved drafts are read, the home page shows neither them nor the sample-projects offer.
  const [draftsRead, setDraftsRead] = useState(false);
  // An error about what was typed; it hides itself as soon as the text changes.
  const [error, setErrorState] = useState<{ message: string; text: string } | undefined>();
  const setError = (message?: string, forText: string = text) => setErrorState(message ? { message, text: forText } : undefined);
  const [confirmError, setConfirmError] = useState<string | undefined>();
  const [choices, setChoices] = useState<RequestPart[] | null>(null);
  const hasChoices = useRef(false);
  useEffect(() => {
    hasChoices.current = !!choices;
  }, [choices]);
  const [chooseFrom, setChooseFrom] = useState<SourceDoc[]>([]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsaved = useRef<Draft | null>(null);
  /** The saved review the request box's text belongs to (it was reviewed from there). */
  const linked = useRef<string | null>(null);
  /** An edited request about to replace its earlier review: asked first. */
  const [changed, setChanged] = useState<{ draft: Draft; sources: SourceDoc[] } | null>(null);
  const [analyzingText, setAnalyzingText] = useState("");
  /** A saved review opened because the same request was reviewed again: the review says so. */
  const [reopened, setReopened] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<Draft | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped whenever the user leaves the reading screen, so a late result doesn't pull them back.
  const run = useRef(0);

  useEffect(() => {
    listDrafts()
      .then(setDrafts)
      .catch(() => {})
      .finally(() => setDraftsRead(true));
    // Fetch the review code in the background once the page is idle, so "Review request" feels instant.
    const warm = () => {
      // Drafts saved by older rules show today's title on the home list too ("Request for Chai
      // Corner" becomes "Menu card for Chai Corner"); the rest is worked out again when opened.
      loadEngine()
        .then(async ([, , , { freshTitle }]) => {
          let changed = false;
          for (const d of await listDrafts()) {
            if (d.engine === ENGINE_VERSION) continue;
            const title = freshTitle(d.title, d.sources);
            if (title !== d.title) {
              await saveDraft({ ...d, title }, false);
              changed = true;
            }
          }
          if (changed) setDrafts(await listDrafts());
        })
        .catch(() => {});
      loadReview();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void) => number;
    };
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 1500);
  }, []);

  // Which screen is up, for CSS: the background holds still on the working screens.
  useEffect(() => {
    document.documentElement.dataset.view = view;
  }, [view]);

  // Keep the browser's back and forward buttons inside the app.
  useEffect(() => {
    // After a page refresh: reopen the review that was on screen, otherwise start at home.
    const start = history.state as { view?: View; draftId?: string } | null;
    if (start?.view === "review" && start.draftId) {
      loadDraft(start.draftId).then((d) => {
        if (d) {
          setDraft(d);
          setView("review");
        } else history.replaceState({ view: "input" }, "", location.pathname);
      });
    } else if (start?.view !== "input") {
      history.replaceState({ view: "input" }, "", location.pathname);
    }
    const onPop = async (e: PopStateEvent) => {
      run.current++;
      const st = e.state as { view?: View; draftId?: string } | null;
      if (st?.view === "review" && st.draftId) {
        const d = await loadDraft(st.draftId);
        if (d) {
          setDraft(d);
          setView("review");
          return;
        }
      }
      // The chooser lives in memory: after a reload there is nothing to choose from, so go home.
      if (st?.view === "confirm" || (st?.view === "choose" && hasChoices.current)) {
        setView(st.view);
        return;
      }
      setView("input");
      setDraft(null);
      // Back to the home page: save what was just done, then show the drafts as they are now.
      const left = unsaved.current;
      unsaved.current = null;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      (left ? saveDraft(left) : Promise.resolve()).then(() => listDrafts().then(setDrafts));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const showReview = useCallback((d: Draft) => {
    setDraft(d);
    setView("review");
    const st = { view: "review", draftId: d.id };
    if (history.state?.view === "confirm")
      history.replaceState(st, "", "#review");
    else history.pushState(st, "", "#review");
    window.scrollTo({ top: 0 });
  }, []);

  // Each picked file, so a voice note that couldn't be understood can be tried again.
  const picked = useRef(new Map<string, File>());
  const readFile = useCallback((file: File, id: string, language: SpokenLanguage) => {
    picked.current.set(id, file);
    extractFile(
      file,
      id,
          (message) =>
            setFiles((fs) =>
              fs.map((f) => (f.id === id ? { ...f, message } : f)),
            ),
      language,
        )
          .then((source) =>
            setFiles((fs) => {
              // Two files with the same text (a PDF and its screenshot, a PNG and a JPG whose text reader
              // got a letter different): keep one, say why, so the request isn't counted twice.
              const same = fs.find((f) => f.id !== id && f.status === "ready" && f.source && nearSame(f.source.text, source.text));
              const exact = same && flat(same.source!.text) === flat(source.text);
              return fs.map((f) =>
                f.id !== id
                  ? f
                  : same
                    ? { ...f, status: "error", message: `${exact ? "Same text" : "Almost the same text"} as “${same.name}”, so it was left out.` }
                    : { ...f, status: "ready", source, message: undefined },
              );
            }),
          )
          .catch((e: unknown) =>
            setFiles((fs) =>
              fs.map((f) =>
                f.id === id
                  ? {
                      ...f,
                      status: "error",
                      message:
                        e instanceof Error
                          ? e.message
                          : "Could not read this file",
                    }
                  : f,
              ),
            ),
          );
  }, []);

  /** Reads a voice note again, in the language given ("Try Hindi"), after it couldn't be understood. */
  const retryFile = useCallback(
    (id: string, language: SpokenLanguage) => {
      const file = picked.current.get(id);
      if (!file) return;
      setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, status: "reading", message: "Reading…", triedIn: language } : f)));
      readFile(file, id, language);
    },
    [readFile],
  );

  const addFiles = useCallback(
    (incoming: File[]) => {
      setError(undefined);
      // The same file twice adds nothing: skip it and say so.
      const have = new Set(files.filter((f) => f.status !== "error").map((f) => f.sig));
      const fresh: File[] = [];
      const twice: string[] = [];
      for (const f of incoming) {
        if (have.has(sigOf(f))) twice.push(f.name);
        else {
          have.add(sigOf(f));
          fresh.push(f);
        }
      }
      // Files that failed to read don't take up a place.
      const room = MAX_FILES - files.filter((f) => f.status !== "error").length;
      const notes: string[] = [];
      if (twice.length) notes.push(`${twice.map((n) => `“${n}”`).join(", ")} ${twice.length === 1 ? "is" : "are"} already attached, so ${twice.length === 1 ? "it was" : "they were"} skipped.`);
      if (fresh.length > room) notes.push(`You can attach up to ${MAX_FILES} files per request.`);
      if (notes.length) setError(notes.join(" "));
      for (const file of fresh.slice(0, Math.max(0, room))) {
        const id = uid();
        setFiles((fs) => [
          ...fs,
          {
            id,
            name: file.name,
            kind: kindOf(file),
            status: "reading",
            message: "Reading…",
            sig: sigOf(file),
          },
        ]);
        readFile(file, id, readSpoken());
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setError only reads the current text
    [files, text],
  );

  /** Before reading: one request, or several? Several are offered one at a time. */
  const startReview = useCallback(
    async (sources: SourceDoc[]) => {
      const [, , , { splitRequests }] = await loadEngine();
      const parts = splitRequests(sources);
      if (parts.length > 1) {
        setChooseFrom(sources);
        setChoices(parts);
        setView("choose");
        if (history.state?.view === "confirm") history.replaceState({ view: "choose" }, "", "#choose");
        else history.pushState({ view: "choose" }, "", "#choose");
        window.scrollTo({ top: 0 });
        return false;
      }
      return true;
    },
    [],
  );

  /**
   * Reads a request (the AI when it can, the rules always) and saves it. Reading the same
   * request again updates its draft instead of adding another copy with a different score;
   * the plan settings and the client's name are kept.
   */
  const readAndSave = useCallback(async (sources: SourceDoc[], replace?: Draft, name?: string, shared?: string[], keep = false, sharedWith?: string[]): Promise<Draft> => {
    const [{ buildAnalysis }, { buildBrief, nameSharedBudget }, { maskText }, { titleOf, brandOf, freshTitle }] = await loadEngine();
    let maskMap: Record<string, string> = {};
    const masked = sources.map((s) => {
      const m = maskText(s.text, maskMap);
      maskMap = m.map;
      return { id: s.id, name: s.name, text: m.text };
    });

    let ai: AiResult | null = null;
    let note: string | undefined;
    // A slow or hung AI must not keep people waiting: after 25 s, use the rules alone.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sources: masked }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.result) ai = data.result as AiResult;
      else note = data.message || "AI unavailable. Read by rules only.";
    } catch {
      note = ctrl.signal.aborted
        ? "The AI took too long, so this was read by rules only."
        : navigator.onLine === false
          ? "You seem to be offline. Read by rules only."
          : "Couldn’t reach the AI. Read by rules only.";
    } finally {
      clearTimeout(timer);
    }

    const analysis = buildAnalysis(sources, ai, maskMap, note);
    const now = Date.now();
    // A request split out of a longer message is named for what it is ("Logo for the bakery"), not
    // by its first words ("Also, separately, my sister runs…"); no two drafts share a title.
    const base = name ?? titleOf(sources);
    const brand = brandOf(sources.map((s) => s.text).join("\n"));
    const title = distinctTitle(base, await listDrafts(), replace?.id, brand && / for the [^,]+$/.test(base) ? base.replace(/ for the [^,]+$/, ` for ${brand}`) : undefined);
    const fresh = { title, createdAt: now, updatedAt: now, sources, analysis, brief: nameSharedBudget(buildBrief(analysis), sharedWith ?? replace?.sharedWith), questions: analysis.questions, engine: ENGINE_VERSION, readAt: now, ai, maskMap, ...(shared?.length ? { shared } : {}), ...((sharedWith ?? replace?.sharedWith)?.length ? { sharedWith: sharedWith ?? replace?.sharedWith } : {}) };
    // Replacing an earlier review (the user said so): same draft, new brief, questions and plan.
    const d: Draft = replace
      ? keep
        ? { ...replace, ...fresh, title: freshTitle(replace.title, sources), createdAt: replace.createdAt }
        : { id: replace.id, ...fresh, createdAt: replace.createdAt, reply: replace.reply?.clientName ? { clientName: replace.reply.clientName } : undefined }
      : { id: uid(), ...fresh };
    await saveDraft(d);
    return d;
  }, []);

  const clearAttachments = useCallback(() => {
    setFiles([]);
    setPending([]);
  }, []);

  const analyze = useCallback(
    async (sources: SourceDoc[], replace?: Draft, name?: string, shared?: string[], sharedWith?: string[]) => {
      setAnalyzingText(
        sources
          .map((s) => s.text)
          .join("\n\n")
          .slice(0, 600),
      );
      setView("analyzing");
      window.scrollTo({ top: 0 });
      const started = Date.now();
      const myRun = ++run.current;
      const d = await readAndSave(sources, replace, name, shared, false, sharedWith);
      linked.current = d.id;
      // Keep the reading screen up long enough to be read, not flash past.
      const wait = 1400 - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      setDrafts(await listDrafts());
      // The user went elsewhere while we were reading: keep the draft, don't jump.
      if (myRun !== run.current) return;
      // The files are read into the review now: they don't stay attached for the next request.
      clearAttachments();
      showReview(d);
    },
    [showReview, readAndSave, clearAttachments],
  );

  /** One of several requests picked: review it now, and save the others as drafts for later. */
  const pickRequest = useCallback(
    (part: RequestPart, all: RequestPart[]) => {
      void (async () => {
        // A part already reviewed opens its saved review instead of making a second copy.
        const saved = sameRequest(await listDrafts(), part.sources);
        if (saved) {
          linked.current = saved.id;
          clearAttachments();
          setReopened(saved.id);
          showReview(saved);
        } else analyze(part.sources, undefined, part.label, part.shared, budgetSharedWith(part, all));
        for (const other of all.filter((p) => p !== part)) if (!sameRequest(await listDrafts(), other.sources)) await readAndSave(other.sources, undefined, other.label, other.shared, false, budgetSharedWith(other, all));
        setDrafts(await listDrafts());
      })();
    },
    [analyze, readAndSave, clearAttachments, showReview],
  );

  const submit = async (textOverride?: string) => {
    setError(undefined);
    // WhatsApp timestamps and names come off before anything is read (typed text and screenshots).
    const raw = (textOverride ?? text).trim();
    const typed = stripChatStamps(raw);
    // The sender's name is read first: it comes off with the timestamps, but the reply greets them by it.
    const typedFrom = chatSender(raw);
    const sources: SourceDoc[] = [];
    if (typed)
      sources.push({
        id: "typed",
        name: "Typed message",
        kind: "text",
        text: typed,
        ...(typedFrom ? { chatFrom: typedFrom } : {}),
      });
    const fileSources = files
      .filter((f) => f.status === "ready" && f.source)
      .map((f) => (f.source!.kind === "image" || f.source!.kind === "text" || f.source!.kind === "txt" ? { ...f.source!, text: stripChatStamps(f.source!.text), ...(chatSender(f.source!.text) ? { chatFrom: chatSender(f.source!.text) } : {}) } : f.source!));
    sources.push(...fileSources);
    if (sources.length === 0) return;
    // "hi" or keyboard mashing is not a project: ask for the request instead of reading it.
    const thin = fileSources.length === 0 ? notARequest(typed) : null;
    if (thin) {
      setError(thin, textOverride ?? text);
      return;
    }
    if (fileSources.length > 0) {
      setConfirmError(undefined);
      setPending(sources);
      setView("confirm");
      history.pushState({ view: "confirm" }, "", "#check");
      window.scrollTo({ top: 0 });
    } else if (!(await reopenIfUnchanged(sources, typed)) && (await startReview(sources))) {
      analyze(sources);
    }
  };

  /**
   * Review pressed on a request that already has a saved review. Unchanged: that review opens as
   * it is, brief edits, plan and progress kept. Edited since it was reviewed: ask before its
   * brief, questions and plan are replaced. Anything else is a new request. True when handled.
   */
  const reopenIfUnchanged = async (sources: SourceDoc[], typed: string): Promise<boolean> => {
    const same = sameRequest(await listDrafts(), sources);
    if (same) {
      linked.current = same.id;
      clearAttachments();
      setReopened(same.id);
      await openDraft(same);
      return true;
    }
    const prior = linked.current && !files.length ? await loadDraft(linked.current) : undefined;
    const priorTyped = prior?.sources.find((s) => s.id === "typed")?.text ?? "";
    if (!prior || !priorTyped) return false;
    // The same words as its review (its files were cleared after reading): open that review.
    if (requestKey([{ text: priorTyped }]) === requestKey([{ text: typed }])) {
      setReopened(prior.id);
      await openDraft(prior);
      return true;
    }
    if (likeness(priorTyped, typed) >= 0.5) {
      setChanged({ draft: prior, sources });
      return true;
    }
    return false;
  };

  /** From the check screen: the files' text must read as a request too. */
  const continueFromConfirm = async () => {
    const ready = pending.filter((p) => p.text.trim());
    const thin = notARequest(ready.map((p) => p.text).join("\n"));
    if (thin) {
      setConfirmError(thin.replace(/^“[^”]*” is a greeting/, "This is a greeting"));
      return;
    }
    setConfirmError(undefined);
    if (!(await reopenIfUnchanged(ready, "")) && (await startReview(ready))) analyze(ready);
  };

  /** Saving is held back while typing, so a keystroke never waits on storage. */
  const flushSave = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const d = unsaved.current;
    unsaved.current = null;
    if (d) await saveDraft(d);
  }, []);
  useEffect(() => {
    const away = () => {
      if (document.visibilityState === "hidden") flushSave();
    };
    window.addEventListener("pagehide", flushSave);
    document.addEventListener("visibilitychange", away);
    return () => {
      window.removeEventListener("pagehide", flushSave);
      document.removeEventListener("visibilitychange", away);
    };
  }, [flushSave]);

  /**
   * Opens a draft as it is stored now. The home page's list can be older than the draft (after
   * the Back button), and opening that copy would save it over the newer progress.
   */
  const openDraft = useCallback(
    async (d: Draft) => {
      await flushSave();
      let open = (await loadDraft(d.id)) ?? d;
      // Saved by older rules or on another day: worked out again with today's rules and date, keeping
      // the user's own edits. A draft whose AI answer wasn't saved is read again in full.
      const { isStale, refreshableHere, refreshDraft } = await import("@/lib/refresh-draft");
      if (isStale(open)) {
        open = refreshableHere(open) ? refreshDraft(open) : await readAndSave(open.sources, open, open.title, open.shared, true).catch(() => open);
        await saveDraft(open);
        setDrafts(await listDrafts());
      }
      showReview(open);
    },
    [flushSave, showReview, readAndSave],
  );

  const goHome = () => {
    run.current++;
    flushSave().then(() => listDrafts().then(setDrafts));
    if (view !== "input")
      history.pushState({ view: "input" }, "", location.pathname);
    setView("input");
    setDraft(null);
    window.scrollTo({ top: 0 });
  };

  const startNew = () => {
    linked.current = null;
    setChanged(null);
    setText("");
    setFiles([]);
    setPending([]);
    goHome();
  };

  const updateDraft = (d: Draft) => {
    setDraft(d);
    unsaved.current = d;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushSave, 400);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen">
        <Header
          onHome={goHome}
          onNew={view === "input" ? undefined : startNew}
        />
        {view === "input" && (
          <InputView
            text={text}
            // The first change to the request clears an alert about it.
            setText={(t) => {
              setText(t);
              setErrorState(undefined);
              setChanged(null);
            }}
            files={files}
            onAddFiles={addFiles}
            onRetryFile={retryFile}
            onRemoveFile={(id) =>
              setFiles((fs) => fs.filter((f) => f.id !== id))
            }
            onSubmit={submit}
            drafts={drafts}
            draftsRead={draftsRead}
            onOpenDraft={openDraft}
            onLoadSamples={async () => {
              // Sample projects are read by the built-in rules only, so they never spend the free AI quota.
              const [[{ buildAnalysis }, { buildBrief }], { SAMPLE_PROJECTS }] =
                await Promise.all([loadEngine(), import("@/lib/samples")]);
              const base = Date.now();
              const existing = await listDrafts();
              for (const [k, p] of SAMPLE_PROJECTS.entries()) {
                // A sample already in the list is not saved a second time.
                if (sameRequest(existing, [{ text: p.text }])) continue;
                const sources: SourceDoc[] = [
                  {
                    id: "typed",
                    name: "Typed message",
                    kind: "text",
                    text: p.text,
                  },
                ];
                const analysis = buildAnalysis(
                  sources,
                  null,
                  {},
                  "Sample project · read by the built-in rules.",
                );
                const t = base - k * 60_000;
                await saveDraft({
                  engine: ENGINE_VERSION,
                  readAt: base,
                  ai: null,
                  id: uid(),
                  title: p.title,
                  createdAt: t,
                  updatedAt: t,
                  sources,
                  analysis,
                  brief: buildBrief(analysis),
                  questions: analysis.questions,
                });
              }
              setDrafts(await listDrafts());
            }}
            onDeleteDraft={async (id) => {
              const gone = drafts.find((d) => d.id === id);
              await deleteDraft(id);
              setDrafts(await listDrafts());
              if (gone) {
                if (undoTimer.current) clearTimeout(undoTimer.current);
                setDeleted(gone);
                undoTimer.current = setTimeout(() => setDeleted(null), 6000);
              }
            }}
            error={error}
            changed={
              changed && {
                title: changed.draft.title,
                onReplace: () => {
                  const { draft: old, sources } = changed;
                  setChanged(null);
                  analyze(sources, old);
                },
                onKeepBoth: () => {
                  const { sources } = changed;
                  setChanged(null);
                  startReview(sources).then((one) => {
                    if (one) analyze(sources);
                  });
                },
                onCancel: () => setChanged(null),
              }
            }
          />
        )}
        {view === "confirm" && (
          <div className="step-in">
          <ConfirmView
            sources={pending}
            totalLimit={MAX_TOTAL_CHARS}
            onChange={(id, t) =>
              setPending((ps) =>
                ps.map((p) =>
                  p.id === id
                    ? {
                        ...p,
                        text: t,
                        pages: t === p.text ? p.pages : undefined,
                        // Edited by the user: they have checked the words.
                        doubtful: undefined,
                      }
                    : p,
                ),
              )
            }
            onBack={() => history.back()}
            onContinue={continueFromConfirm}
            error={confirmError}
          />
          </div>
        )}
        {view === "choose" && choices && (
          <div className="step-in">
            <RequestChooser
              parts={choices}
              onPick={(part) => pickRequest(part, choices)}
              onAll={() => analyze(chooseFrom)}
              onBack={() => history.back()}
            />
          </div>
        )}
        {/* Gone the moment it's done or you move on: no exit animation to linger. */}
        {deleted && view === "input" && (
          <div
            role="status"
            className="toast-in fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-full bg-ink py-2 pl-5 pr-2 text-sm font-medium text-white shadow-lg"
          >
            Draft deleted
            <button
              onClick={async () => {
                await saveDraft(deleted);
                setDrafts(await listDrafts());
                setDeleted(null);
              }}
              className="min-h-9 rounded-full bg-lime px-4 font-semibold text-ink"
            >
              Undo
            </button>
          </div>
        )}
        {view === "analyzing" && (
          <div className="step-in">
            <Analyzing text={analyzingText} onCancel={goHome} />
          </div>
        )}
        {view === "review" && draft && (
          <div className="step-in">
            <ReviewView
              key={draft.id}
              draft={draft}
              onChange={updateDraft}
              onNew={startNew}
              reopened={reopened === draft.id}
              onSeenReopened={() => setReopened(null)}
            />
          </div>
        )}
      </div>
    </MotionConfig>
  );
}

function Analyzing({ text, onCancel }: { text: string; onCancel: () => void }) {
  const steps = [
    "Masking phone numbers and emails",
    "Reading every line",
    "Checking every quote against the request",
    "Listing what is missing",
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(
      () => setI((x) => Math.min(x + 1, steps.length - 1)),
      900,
    );
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <main
      className="mx-auto flex max-w-2xl flex-col items-center gap-8 px-5 py-14 sm:py-20"
      aria-live="polite"
      aria-busy="true"
    >
      <h1 className="text-center font-display text-3xl font-bold tracking-tight sm:text-4xl">
        Reading the request…
      </h1>
      <div className="shadow-card relative w-full overflow-hidden rounded-[26px] border border-line bg-white p-6">
        <div
          aria-hidden
          className="scan-bar pointer-events-none absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-transparent via-lime/40 to-transparent"
        />
        <p className="relative line-clamp-6 whitespace-pre-wrap text-lg leading-relaxed text-ink-2">
          {text || "Your files"}
        </p>
      </div>
      <ul className="flex w-full max-w-sm flex-col gap-3">
        {steps.map((s, k) => (
          <motion.li
            key={s}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: k <= i ? 1 : 0.45, x: 0 }}
            transition={{ delay: k * 0.08 }}
            className="flex items-center gap-3 text-[15px]"
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition-colors ${k < i ? "bg-ok text-white" : k === i ? "bg-lime text-ink ring-2 ring-ink" : "bg-line text-ink-3"}`}
            >
              {k < i ? "✓" : k + 1}
            </span>
            {s}
          </motion.li>
        ))}
      </ul>
      <button
        onClick={onCancel}
        className="min-h-11 rounded-2xl border border-line bg-white px-5 text-sm font-medium text-ink-2 transition-colors hover:border-ink hover:text-ink"
      >
        Cancel and edit the request
      </button>
    </main>
  );
}
