"use client";

import { AnimatePresence, motion } from "motion/react";
import { DropdownMenu, Tooltip } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { refreshAnalysis } from "@/lib/engine/analyze";
import {
  buildBrief,
  briefToText,
  deliverableName,
  resolvedValue,
  isInChecklist,
  sourceLabel,
  type Brief,
  type BriefField,
} from "@/lib/engine/brief";
import { decisionsFor, PROJECT_TYPE_LABEL } from "@/lib/engine/checklists";
import { countsOf, openInOrder, pointsOf, questionNumber, type Point } from "@/lib/engine/points";
import type {
  Analysis,
  Item,
  Question,
  SourceDoc,
  Tension,
} from "@/lib/engine/types";
import type { Draft } from "@/lib/drafts";
import { FieldEditor } from "./FieldEditor";
import { ReplyPanel } from "./ReplyPanel";
import { playVoiceAt, VoicePlayer } from "./VoicePlayer";
import { formatTime, momentAt } from "@/lib/transcript";
import { PlanTab } from "./PlanTab";
import { questionsForTone, replyToneOf } from "@/lib/reply";
import { FullBrief, withDeepQuestions } from "./FullBrief";
import { FEATURES } from "@/lib/features";
import { sourceTag } from "@/lib/source-tag";
import {
  AlertIcon,
  ArrowIcon,
  CheckIcon,
  CopyIcon,
  PlayIcon,
  PrintIcon,
  XIcon,
} from "./icons";

type Tab = "review" | "brief" | "questions" | "plan";


export function ReviewView({
  draft,
  onChange,
  onNew,
  reopened,
  onSeenReopened,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onNew?: () => void;
  /** Opened because the same request was reviewed again: say so, once. */
  reopened?: boolean;
  onSeenReopened?: () => void;
}) {
  // Shown for this visit to the review; the next time the draft is opened from the list it isn't.
  const [sameNote] = useState(() => !!reopened);
  useEffect(() => {
    if (reopened) onSeenReopened?.();
  }, [reopened, onSeenReopened]);
  const [noteOpen, setNoteOpen] = useState(true);
  // A draft reopens on the step it was left on (a finished one on its plan), not back at Review.
  const [tab, setTab] = useState<Tab>(() => startTab(draft));
  const [toast, setToast] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { analysis, sources, brief, questions } = draft;

  const onGoStep = (k: number) =>
    setTab((["review", "brief", "questions", "plan"] as const)[k]);

  // A step gets its tick only once it has been opened: jumping from Review to Plan doesn't
  // tick Brief and Questions.
  // The step is also remembered, so the draft reopens where it was left.
  useEffect(() => {
    const opened = (draft.seen ?? []).includes(tab);
    if (!opened || draft.lastTab !== tab) onChange({ ...draft, seen: opened ? draft.seen : [...(draft.seen ?? []), tab], lastTab: tab });
  }, [tab, draft, onChange]);
  // Once a plan exists, every step offers a way straight back to it.
  const viewPlan = FEATURES.plan && ((draft.seen ?? []).includes("plan") || draft.plan) ? () => setTab("plan") : undefined;
  const seen = (["review", "brief", "questions", "plan"] as const)
    .map((t, k) => (t === tab || (draft.seen ?? []).includes(t) ? k : -1))
    .filter((k) => k >= 0);

  /** Switch to the Review tab, highlight a point and scroll to it. */
  const jumpTo = (targetId: string, itemId?: string) => {
    setTab("review");
    if (itemId) setSelected(itemId);
    setTimeout(
      () =>
        document
          .getElementById(targetId)
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      60,
    );
  };
  // One source of truth for every number on this screen: the points (see engine/points.ts).
  const points = useMemo(() => pointsOf(analysis), [analysis]);
  const counts = countsOf(points);
  const pct = counts.pct;
  const open = counts.open;

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** A short message at the bottom of the screen, so every action says what it did. */
  const notify = (message: string, ms = 2200) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  };
  /** Copies and says so; true when the text really reached the clipboard. */
  const copy = async (text: string, label: string) => {
    const ok = await copyText(text);
    notify(ok ? label : "Couldn’t reach the clipboard. Select the text and press Ctrl+C.");
    return ok;
  };
  // A toast belongs to the step it came from: moving to another step clears it.
  const [toastTab, setToastTab] = useState(tab);
  if (toastTab !== tab) {
    setToastTab(tab);
    if (toast) setToast(null);
  }

  const setAnalysis = (a: Analysis) => {
    const fresh = refreshAnalysis(a);
    const rebuilt = buildBrief(fresh, new Date(draft.readAt ?? draft.createdAt));
    const fields = rebuilt.fields.map(
      (f) =>
        draft.brief.fields.find(
          (o) => o.key === f.key && o.status === "user",
        ) ?? f,
    );
    const done = new Set(
      draft.brief.deliverables.filter((d) => d.done).map((d) => d.id),
    );
    onChange({
      ...draft,
      analysis: fresh,
      brief: {
        ...rebuilt,
        fields,
        deliverables: rebuilt.deliverables.map((d) => ({
          ...d,
          done: done.has(d.id),
        })),
      },
      // Keep wording the user already edited for questions that are still open; the Full brief's
      // questions follow, numbered on from the new Quick check.
      questions: withDeepQuestions(
        { analysis: fresh, questions: [] },
        draft.deep,
        fresh.questions.map((q) => {
          const old = draft.questions.find(
            (o) => o.from === q.from && o.priority === q.priority,
          );
          return old ? { ...q, text: old.text } : q;
        }),
      ),
    });
  };

  return (
    <Tooltip.Provider delayDuration={200}>
      <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <div className="no-print mb-5 pt-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-ink-3">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" /> Saved on this
              device
            </div>
            <h1 className="line-clamp-2 max-w-2xl font-display text-2xl font-bold leading-tight tracking-tight sm:text-[28px]">
              {draft.title}
            </h1>
          </div>
        </div>

        {sameNote && noteOpen && (
          <div role="status" className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-[15px]">
            <span>
              <span className="font-semibold">You reviewed this exact text before.</span>{" "}
              <span className="text-ink-2">This is that saved review, with your brief edits and progress kept. Change the text to review it again.</span>
            </span>
            <button onClick={() => setNoteOpen(false)} className="min-h-9 rounded-full border border-line px-4 text-sm font-medium hover:border-ink">
              OK
            </button>
          </div>
        )}

        <section className="panel no-print relative isolate mb-6 flex flex-wrap items-center gap-x-8 gap-y-5 overflow-hidden rounded-[28px] bg-ink px-6 py-6 text-white sm:px-8">
          <div
            aria-hidden
            className="glow-lime pointer-events-none absolute -left-32 -top-32 -z-10 h-80 w-80 rounded-full opacity-30 blur-2xl"
          />
          <div
            className="flex items-baseline gap-2"
            role="group"
            aria-label={`${pct} percent clear`}
          >
            <CountUp
              value={pct}
              className="font-display text-6xl font-[750] leading-none tracking-[-0.04em] text-lime sm:text-7xl"
            />
            <span className="text-[15px] text-[#d4d6db]">clear</span>
          </div>
          <div className="flex min-w-[260px] flex-1 flex-col gap-2.5">
            <div className="text-[15px]">
              {pct >= 80
                ? "Ready to start. "
                : pct >= 50
                  ? "Getting there. "
                  : "Still foggy. "}
              {counts.settled} of {counts.total} key decisions are settled.
              {open > 0 && (
                <span className="text-[#b8bbc2]">
                  {" "}
                  Starting now means guessing on {open}.
                </span>
              )}
            </div>
            <Meter points={points} onJump={jumpTo} />
          </div>
          <div className="flex flex-wrap gap-2 text-sm font-semibold">
            {(
              [
                [
                  "confirmed",
                  "Confirmed",
                  "bg-ok-bg text-ok hover:ring-[#7be0a0]",
                ],
                [
                  "unclear",
                  "Unclear",
                  "bg-warn-bg text-warn hover:ring-[#ffd66b]",
                ],
                [
                  "missing",
                  "Missing",
                  "border border-dashed border-[#6b6e75] bg-[#2a2b2f] hover:ring-[#9a9da5]",
                ],
              ] as const
            ).map(([status, label, cls]) => (
              <button
                key={status}
                onClick={() => jumpTo(`group-${status}`)}
                className={`min-h-9 rounded-xl px-3 py-1.5 ring-2 ring-transparent transition-shadow ${cls}`}
              >
                {counts[status]} {label}
              </button>
            ))}
          </div>
          <div className="w-full text-xs text-[#b8bbc2]">
            {draft.deep ? "Quick check, then Full brief" : "Quick check"} · {PROJECT_TYPE_LABEL[analysis.projectType]} request ·{" "}
            {analysis.usedAI
              ? "Read by AI and rules; every quote checked by code"
              : analysis.aiNote || "Read by rules only"}
            {analysis.droppedQuotes > 0 &&
              ` · ${analysis.droppedQuotes} AI point${analysis.droppedQuotes > 1 ? "s" : ""} dropped because the quote wasn’t in the request`}
          </div>
          {analysis.budgetNote && (
            <p data-budget-note className="w-full rounded-xl bg-paper px-3 py-2 text-sm text-ink-2">
              {analysis.budgetNote}
            </p>
          )}
        </section>

        {tab === "review" && (
          <div key="review" className="step-in">
            <ReviewTab
              analysis={analysis}
              points={points}
              refDate={new Date(draft.readAt ?? draft.createdAt)}
              sources={sources}
              selected={selected}
              setSelected={setSelected}
              onAnalysis={setAnalysis}
              onNext={() => setTab("brief")}
              onGoStep={onGoStep}
              seen={seen}
              onViewPlan={viewPlan}
              extra={<FullBrief draft={draft} onChange={onChange} onQuestions={() => setTab("questions")} />}
              toSend={questionsForTone(questions, replyToneOf(draft.reply, sources)).length}
            />
          </div>
        )}
        {tab === "brief" && (
          <div key="brief" className="step-in">
            <BriefTab
              onNext={() => setTab("questions")}
              onGoStep={onGoStep}
              seen={seen}
              onViewPlan={viewPlan}
              openCount={questions.length}
              brief={brief}
              sources={sources}
              asks={briefAsks(analysis.projectType, questions, analysis.variant)}
              deep={draft.deep}
              shared={draft.shared}
              onBrief={(b) => onChange({ ...draft, brief: b })}
              copy={copy}
              copied={toast}
              notify={notify}
            />
          </div>
        )}
        {tab === "questions" && (
          <div key="questions" className="step-in">
            <div className="mx-auto flex max-w-3xl flex-col gap-5">
              <QuestionsTab
                questions={questions}
                onQuestions={(q) => onChange({ ...draft, questions: q })}
              />
              {questions.length > 0 && (
                <ReplyPanel
                  draft={draft}
                  onReply={(reply) => onChange({ ...draft, reply })}
                  copy={copy}
                  copied={toast}
                />
              )}
              <NextStep
                seen={seen}
                onGo={onGoStep}
                step={2}
                {...(FEATURES.plan
                  ? seen.includes(3) || draft.plan
                    ? {
                        title: "Questions ready. Your plan is made",
                        body: "The plan is saved with this request. Open it to check the dates and what it’s still waiting on.",
                        action: "View plan",
                        onAction: () => setTab("plan"),
                      }
                    : {
                        title: "Questions ready. Now plan the work",
                        body: "Turn the confirmed brief into a dated plan: phases, your hours, and whether it fits the client’s deadline.",
                        action: "Make a work plan",
                        onAction: () => setTab("plan"),
                      }
                  : {
                      title: "Sent them? You’re done here",
                      body: "This review is saved on this device; open it any time from the home page. When the client replies, start a new request with their answers.",
                      action: "Back to the brief",
                      onAction: () => setTab("brief"),
                    })}
                secondary={
                  onNew
                    ? { label: "Start a new request", onClick: onNew }
                    : undefined
                }
              />
            </div>
          </div>
        )}

        {FEATURES.plan && tab === "plan" && (
          <div key="plan" className="step-in flex flex-col gap-5">
            <PlanTab
              draft={draft}
              onPlan={(plan) => onChange({ ...draft, plan })}
              onAsk={() => setTab("questions")}
              copy={copy}
              copied={toast}
              notify={notify}
            />
            <div className="mx-auto w-full max-w-4xl">
              <NextStep
                seen={seen}
                onGo={onGoStep}
                step={3}
                {...(seen.includes(1) && seen.includes(2)
                  ? {
                      title: "Brief, questions and plan: done",
                      body: "Everything is saved on this device; open it any time from the home page. When the client replies, start a new request with their answers.",
                      action: "Back to the brief",
                      onAction: () => setTab("brief"),
                    }
                  : !seen.includes(1) && !seen.includes(2)
                    ? {
                        title: "Plan ready. You skipped the brief and questions",
                        body: "Check both before you send anything to the client: the brief lists what they confirmed, and the questions settle what the plan is still waiting on.",
                        action: "Go to the brief",
                        onAction: () => setTab("brief"),
                      }
                    : !seen.includes(1)
                      ? {
                          title: "Plan ready. You skipped the brief",
                          body: "Check the brief before you send anything to the client: it lists what they confirmed, and the plan is built from it.",
                          action: "Go to the brief",
                          onAction: () => setTab("brief"),
                        }
                      : {
                          title: "Plan ready. You skipped the questions",
                          body: "Check the questions before you send anything to the client: they settle what the plan is still waiting on.",
                          action: "Go to the questions",
                          onAction: () => setTab("questions"),
                        })}
                secondary={
                  onNew
                    ? { label: "Start a new request", onClick: onNew }
                    : undefined
                }
              />
            </div>
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="toast-in no-print fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-sm font-medium text-white shadow-lg"
          >
            {toast}
          </div>
        )}
      </div>
    </Tooltip.Provider>
  );
}

const clamp100 = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0);

/**
 * The score, shown at its final value from the first frame. It used to count up from 0% on
 * animation frames; where frames are slow or paused (background tabs, screenshot tools, busy
 * phones) it sat at 0%. A number people act on never waits for an animation.
 */
function CountUp({ value, className }: { value: number; className?: string }) {
  return <span className={`relative tabular-nums ${className ?? ""}`}>{clamp100(value)}%</span>;
}

function Meter({
  points,
  onJump,
}: {
  points: Point[];
  onJump: (targetId: string, itemId?: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-4 gap-1" role="group" aria-label="Key decisions">
        {points.map((d) => {
          const target =
            d.items.find((i) => i.status === "unclear") ?? d.items[0];
          const state =
            d.status === "unclear"
              ? "Unclear"
              : d.status === "confirmed"
                ? "Confirmed"
                : "Missing";
          return (
            <Tooltip.Root key={d.key}>
              <Tooltip.Trigger asChild>
                <motion.button
                  type="button"
                  whileHover={{ scaleY: 1.5 }}
                  style={{ originX: 0 }}
                  onClick={() =>
                    target && onJump(`item-${target.id}`, target.id)
                  }
                  aria-label={`${d.label}: ${state}. Show this point`}
                  className={`flex-1 cursor-pointer rounded-md transition-colors ${
                    state === "Confirmed"
                      ? "bg-[#7be0a0]"
                      : state === "Unclear"
                        ? "bg-[#ffd66b]"
                        : "border border-dashed border-[#6b6e75] bg-[#3a3b40] hover:bg-[#4a4b52]"
                  }`}
                />
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  sideOffset={6}
                  className="z-50 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-ink shadow-lg"
                >
                  {d.label}: {state} · click to see it
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          );
        })}
      </div>
      <span className="text-[11px] text-[#9a9da5]">
        Tap a segment to jump to that point
      </span>
    </div>
  );
}

/**
 * The hint under an open brief field: the question the client will actually get about it (as
 * worded in Questions, edits included), so the brief and the questions never ask different
 * things. The checklist's general question only covers a field no question is about.
 */
function briefAsks(type: Analysis["projectType"], questions: Question[], variant?: Analysis["variant"]): Record<string, string> {
  const asks: Record<string, string> = Object.fromEntries(decisionsFor(type, variant).map((d) => [d.key, d.question]));
  const done = new Set<string>();
  for (const q of questions) {
    if (!q.decisionKey || done.has(q.decisionKey) || !q.text.trim()) continue;
    done.add(q.decisionKey);
    asks[q.decisionKey] = q.text.trim();
  }
  return asks;
}

/** Where a draft opens: the step it was left on, else the furthest step opened, else Review. */
function startTab(draft: Draft): Tab {
  const ok = (t: Tab) => t !== "plan" || FEATURES.plan;
  if (draft.lastTab && ok(draft.lastTab)) return draft.lastTab;
  return (["plan", "questions", "brief"] as const).find((t) => ok(t) && (draft.seen ?? []).includes(t)) ?? "review";
}

/* ---------------- Review tab ---------------- */

function ReviewTab({
  analysis,
  points,
  refDate,
  sources,
  selected,
  setSelected,
  onAnalysis,
  onNext,
  onGoStep,
  seen,
  onViewPlan,
  extra,
  toSend,
}: {
  /** Shown after the points, before the next step: the Quick check's Go deeper. */
  extra?: React.ReactNode;
  /** The questions the reply will hold, Go deeper's included: the bar counts these. */
  toSend?: number;
  onViewPlan?: () => void;
  analysis: Analysis;
  points: Point[];
  refDate: Date;
  sources: SourceDoc[];
  selected: string | null;
  setSelected: (id: string) => void;
  onAnalysis: (a: Analysis) => void;
  onNext: () => void;
  onGoStep: (k: number) => void;
  seen: number[];
}) {
  // Grouped by point, so the headers match the chips and the score: "simple" and "premium"
  // are two quotes about one decision (look and feel), shown together and counted once.
  // Open points follow question order, and their numbers run on from Unclear into Missing,
  // so "3" here is question 3 on the next screens.
  const confirmed = points.filter((p) => p.status === "confirmed");
  const ordered = openInOrder(points);
  const unclear = ordered.filter((p) => p.status === "unclear");
  const missing = ordered.filter((p) => p.status === "missing");
  const open = unclear.length + missing.length;
  const cards = (group: Point[], from = 1) =>
    group.map((p, n) => (
      <PointCards
        key={p.key}
        n={n + from}
        point={p}
        sources={sources}
        selected={selected}
        onSelect={select}
        onRelabel={relabel}
        refDate={refDate}
      />
    ));

  const relabel = (id: string, status: "confirmed" | "unclear" | "remove") => {
    const items =
      status === "remove"
        ? analysis.items.filter((i) => i.id !== id)
        : analysis.items.map((i) =>
            i.id === id ? { ...i, status, origin: "user" as const } : i,
          );
    onAnalysis({ ...analysis, items });
  };

  const select = (id: string) => {
    setSelected(id);
    const item = analysis.items.find((i) => i.id === id);
    if (item?.receipt)
      document
        .getElementById(`src-${item.receipt.sourceId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document
      .getElementById(`item-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col gap-4 lg:sticky lg:top-4">
        {sources.map((s) => (
          <SourceCard
            key={s.id}
            source={s}
            analysis={analysis}
            selected={selected}
            onSelect={select}
          />
        ))}
        {analysis.tensions.map((t) => (
          <TensionCard key={t.id} t={t} />
        ))}
        <ClientAsks asks={analysis.clientAsks} />
      </section>

      <section className="flex flex-col gap-6">
        <Group
          id="group-confirmed"
          title="Confirmed"
          count={confirmed.length}
          dot="bg-[#1e9e57]"
          empty="Nothing in the request is stated clearly enough to confirm yet."
        >
          <AnimatePresence initial={false}>{cards(confirmed)}</AnimatePresence>
        </Group>
        <Group
          id="group-unclear"
          title="Unclear"
          count={unclear.length}
          dot="bg-[#e3a008]"
          empty="No vague wording found."
        >
          <AnimatePresence initial={false}>{cards(unclear)}</AnimatePresence>
        </Group>
        <Group
          id="group-missing"
          title="Missing"
          count={missing.length}
          note="the request never mentions these"
          dot="border-2 border-dashed border-ink-3"
          empty="Every key decision is mentioned."
        >
          <ol className="flex flex-col gap-2">
            {missing.map((p, n) => {
              const m = p.items[0];
              const id = m?.id ?? p.key;
              return (
                <motion.li
                  layout
                  key={p.key}
                  id={`item-${id}`}
                  onClick={() => setSelected(id)}
                  className={`flex scroll-mt-24 gap-3 rounded-2xl border-[1.5px] border-dashed px-4 py-3 transition-colors ${
                    selected === id
                      ? "border-ink bg-white"
                      : "border-[#b9bcc2] dark:border-[#3d3f46] bg-[#fafaf8] dark:bg-[#141519]"
                  }`}
                >
                  <Num n={unclear.length + n + 1} tone="missing" />
                  <span>
                    <span className="block font-semibold">{p.label}</span>
                    <span className="block text-sm text-ink-2">Ask: {p.ask}</span>
                  </span>
                </motion.li>
              );
            })}
          </ol>
        </Group>
        {extra}
        <NextStep
          seen={seen}
          onGo={onGoStep}
          step={0}
          title={
            open > 0 || (toSend ?? 0) > 0
              ? `${open} ${open === 1 ? "point" : "points"} still open, ${(toSend ?? open) === 1 ? "one question" : `${toSend ?? open} questions`} to send`
              : "Everything checks out"
          }
          body="Next, turn the confirmed points into a brief you can edit, print or share."
          action="Build the brief"
          onAction={onNext}
          secondary={onViewPlan ? { label: "View plan", onClick: onViewPlan } : undefined}
        />
      </section>
    </div>
  );
}

const STEPS = FEATURES.plan
  ? ["Review", "Brief", "Questions", "Plan"]
  : ["Review", "Brief", "Questions"];

function NextStep({
  step,
  title,
  body,
  action,
  onAction,
  secondary,
  onGo,
  seen,
}: {
  onGo: (step: number) => void;
  /** Steps opened so far (0 = review … 3 = plan). */
  seen: number[];
  step: number;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
  secondary?: { label: string; onClick: () => void };
}) {
  return (
    // Static: this panel holds the step buttons. A scroll-linked entrance moved it (and them) up to
    // 36 px while the page scrolled, so a click could land where the button no longer was, and the
    // panel became its own layer just as it came in at the bottom of the screen.
    <section className="no-print flex flex-col gap-5 rounded-[26px] border border-line bg-white p-6 sm:p-7">
      <ol
        className={`grid ${STEPS.length === 3 ? "grid-cols-3" : "grid-cols-2"} gap-2 text-[13px] font-semibold sm:flex sm:items-center`}
        aria-label="Progress"
      >
        {STEPS.map((label, k) => {
          // Ticked: opened and left. The step you're on is ticked too once every step has been opened.
          const done = k === step ? STEPS.every((_, j) => seen.includes(j)) : seen.includes(k);
          // Jumped past without opening: not ticked (it wasn't looked at), but marked so it doesn't look untouched.
          const skipped = !done && k < step && !seen.includes(k);
          return (
          <li key={label} className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onGo(k);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              aria-current={k === step ? "step" : undefined}
              aria-label={`Go to ${label}`}
              data-done={done || undefined}
              data-skipped={skipped || undefined}
              title={skipped ? `${label}: skipped` : undefined}
              className={`flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full px-2.5 py-1 transition-colors sm:w-auto sm:px-3 ${
                done || k === step
                  ? "bg-ink text-white hover:bg-ink/85"
                  : skipped
                    ? "border border-dashed border-warn bg-warn-bg text-warn hover:bg-line"
                    : "bg-paper text-ink-2 hover:bg-line"
              } ${k === step ? "ring-2 ring-lime ring-offset-2" : ""}`}
            >
              <span className={done || k === step ? "text-lime" : ""}>{done ? "✓" : skipped ? "–" : k + 1}</span>
              {label}
            </button>
            {skipped && <span className="sr-only">(skipped)</span>}
            {k < STEPS.length - 1 && (
              <span
                aria-hidden
                className={`hidden h-px w-8 sm:block ${done && seen.includes(k + 1) ? "bg-ink" : "bg-line"}`}
              />
            )}
          </li>
          );
        })}
      </ol>
      {step === 2 && !seen.includes(1) && (
        <p className="-mt-2 text-[13px] text-ink-2">
          You skipped the brief. It lists what the client confirmed, and the email recaps it.{" "}
          <button type="button" onClick={() => { onGo(1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="font-semibold text-ink underline underline-offset-2">
            Check the brief
          </button>
        </p>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">
            {title}
          </h2>
          <p className="mt-1 max-w-md text-[15px] leading-relaxed text-ink-2">
            {body}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {secondary && (
            <button
              onClick={secondary.onClick}
              className="min-h-12 whitespace-nowrap rounded-2xl border border-line px-5 font-medium transition-colors hover:border-ink"
            >
              {secondary.label}
            </button>
          )}
          <button
            onClick={() => {
              onAction();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="group flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-ink px-6 font-semibold text-white transition-transform hover:-translate-y-px"
          >
            {action}{" "}
            <ArrowIcon className="h-[18px] w-[18px] text-lime transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>
    </section>
  );
}

function Num({
  n,
  tone,
}: {
  n: number;
  tone: "confirmed" | "unclear" | "missing";
}) {
  const cls =
    tone === "confirmed"
      ? "bg-ok-bg text-ok"
      : tone === "unclear"
        ? "bg-warn-bg text-warn"
        : "border border-dashed border-ink-3 text-ink-2";
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${cls}`}
    >
      {n}
    </span>
  );
}

function Group({
  id,
  title,
  note,
  dot,
  empty,
  count,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  dot: string;
  empty: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className="flex scroll-mt-6 flex-col gap-2.5">
      <h2 className="flex items-center gap-2 font-display text-[22px] font-bold tracking-tight">
        <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
        {title}
        <span className="rounded-full bg-white px-2 py-0.5 font-sans text-sm font-semibold text-ink-2 ring-1 ring-line">
          {count}
        </span>
        {note && (
          <span className="font-sans text-sm font-normal text-ink-3">
            · {note}
          </span>
        )}
      </h2>
      {count > 0 ? children : <p className="text-sm text-ink-3">{empty}</p>}
    </div>
  );
}

/** One point: a single card, or several quotes about the same decision shown (and counted) together. */
/** "2 quotes, pulling in different directions" or, for one quote, the words it clashes with. */
function pointNote(point: Point): string {
  const quotes = new Set(point.items.map((i) => i.receipt?.quote).filter(Boolean));
  const n = point.items.length;
  const count = `${n} ${n === 1 ? "quote" : "quotes"}`;
  if (point.conflict?.length) return `${point.conflict.length} different ${point.decisionKey === "budget" ? "budgets" : "deadlines"} in the message`;
  if (point.tensions.length === 0) return count;
  if (n > 1) return `${count}, pulling in different directions`;
  const other = point.tensions
    .flatMap((t) => [t.a.quote, t.b.quote])
    .filter((q) => !quotes.has(q));
  return other.length ? `clashes with “${other[0]}”` : `${count}, pulling in different directions`;
}

function PointCards({
  n,
  point,
  sources,
  selected,
  onSelect,
  onRelabel,
  refDate,
}: {
  n: number;
  point: Point;
  sources: SourceDoc[];
  selected: string | null;
  onSelect: (id: string) => void;
  onRelabel: (id: string, s: "confirmed" | "unclear" | "remove") => void;
  refDate: Date;
}) {
  const card = (i: Item, num: number) => (
    <ItemCard
      key={i.id}
      n={num}
      item={i}
      sources={sources}
      selected={selected === i.id}
      onSelect={onSelect}
      onRelabel={onRelabel}
      refDate={refDate}
    />
  );
  if (point.items.length === 1 && point.tensions.length === 0) return card(point.items[0], n);
  return (
    <motion.div
      layout
      id={`point-${point.key}`}
      className="flex scroll-mt-24 flex-col gap-2 rounded-[24px] border border-line bg-white/50 p-2 dark:bg-white/[0.03]"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-2 pt-1.5">
        <Num n={n} tone={point.status === "confirmed" ? "confirmed" : "unclear"} />
        <span className="text-[17px] font-semibold">{point.label}</span>
        <span className="text-sm text-ink-3">
          · {pointNote(point)} · one question
        </span>
      </div>
      {point.items.map((i) => card(i, 0))}
    </motion.div>
  );
}

function ItemCard({
  n,
  item,
  sources,
  selected,
  onSelect,
  onRelabel,
  refDate,
}: {
  /** 0 inside a group of quotes: the group carries the number. */
  n: number;
  item: Item;
  sources: SourceDoc[];
  selected: boolean;
  onSelect: (id: string) => void;
  onRelabel: (id: string, s: "confirmed" | "unclear" | "remove") => void;
  refDate: Date;
}) {
  const ok = item.status === "confirmed";
  const many = sources.length > 1;
  // What a confirmed deadline or budget means in real terms: "10 din" → a date, "15000" → ₹15,000.
  const meaning =
    ok && (item.decisionKey === "deadline" || item.decisionKey === "budget")
      ? resolvedValue(item.decisionKey, [item.receipt?.quote ?? "", item.title], refDate)?.value
      : undefined;
  return (
    <motion.div
      layout
      id={`item-${item.id}`}
      initial={{ y: 8 }}
      animate={{ y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.2 }}
      onClick={() => onSelect(item.id)}
      className={`group scroll-mt-24 cursor-pointer overflow-hidden rounded-[20px] bg-white transition-[border-color,box-shadow] ${
        selected
          ? "shadow-card border-2 border-ink"
          : "border border-line hover:border-ink/40"
      }`}
    >
      <div className="flex items-start gap-3 py-3 pl-4 pr-2">
        <span className="pt-0.5">
          {n > 0 ? (
            <Num n={n} tone={ok ? "confirmed" : "unclear"} />
          ) : (
            <span aria-hidden className={`mx-2 mt-2 block h-2.5 w-2.5 rounded-full ${ok ? "bg-[#1e9e57]" : "bg-[#e3a008]"}`} />
          )}
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSelect(item.id);
          }}
          className="min-w-0 flex-1 text-left"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[17px] font-semibold leading-snug">
              {item.title}
            </span>
            {item.origin === "user" && (
              <span className="rounded-md bg-lime-soft px-2 py-0.5 text-xs font-semibold text-[#3b4a00]">
                set by you
              </span>
            )}
          </span>
          {meaning && (
            <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-ok-bg px-2 py-0.5 text-sm font-semibold text-ok">
              <ArrowIcon className="h-3.5 w-3.5" /> {meaning}
            </span>
          )}
          {item.why && (
            <span className="mt-1 block text-sm leading-relaxed text-ink-2">
              {item.why}
            </span>
          )}
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            onClick={(e) => e.stopPropagation()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-3 transition-colors hover:bg-paper hover:text-ink data-[state=open]:bg-ink data-[state=open]:text-white"
            aria-label={`Change label for ${item.title}`}
          >
            <span aria-hidden className="text-lg leading-none">
              ⋯
            </span>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={4}
              className="z-50 min-w-[200px] rounded-2xl border border-line bg-white p-1.5 text-sm shadow-xl"
            >
              <DropdownMenu.Item
                onSelect={() =>
                  onRelabel(item.id, ok ? "unclear" : "confirmed")
                }
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 outline-none data-[highlighted]:bg-paper"
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${ok ? "bg-[#e3a008]" : "bg-[#1e9e57]"}`}
                />
                {ok ? "Mark as unclear" : "Mark as confirmed"}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => onRelabel(item.id, "remove")}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-red-700 outline-none data-[highlighted]:bg-red-50 dark:text-red-300 dark:data-[highlighted]:bg-red-950/50"
              >
                <XIcon className="h-3.5 w-3.5" />
                Remove this point
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {item.receipt && (
        <div
          className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t-2 border-dashed px-4 py-2.5 ${
            ok
              ? "border-[#bfe6ce] dark:border-[#1f4a30] bg-[#f3fbf6] dark:bg-[#0f2419]"
              : "border-[#f2d78a] dark:border-[#5c4a14] bg-[#fffaeb] dark:bg-[#211a06]"
          }`}
        >
          <span
            className={`font-mono text-[13px] ${ok ? "text-ok" : "text-warn"}`}
          >
            “{item.receipt.quote}”
          </span>
          <span
            className="flex items-center gap-1 text-[11px] text-ink-3"
            title="Found word for word in the request"
          >
            {many && (
              <span className="font-mono">
                {sourceLabel(sources, item.receipt)} ·
              </span>
            )}
            <CheckIcon className="h-3 w-3" /> in the request
          </span>
          {(() => {
            const r = item.receipt;
            const src = sources.find((x) => x.id === r.sourceId);
            const t = src?.kind === "audio" && src.audio ? momentAt(src, r.start) : null;
            return t === null ? null : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  playVoiceAt(r.sourceId, t);
                }}
                aria-label={`Play the voice note from ${formatTime(t)}`}
                className="flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 font-mono text-[12px] text-ink-2 hover:border-ink hover:text-ink"
              >
                <PlayIcon className="h-3 w-3" /> said at {formatTime(t)}
              </button>
            );
          })()}
        </div>
      )}
    </motion.div>
  );
}

function SourceCard({
  source,
  analysis,
  selected,
  onSelect,
}: {
  source: SourceDoc;
  analysis: Analysis;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const segments = useMemo(() => {
    const marks = analysis.items
      .filter(
        (i) =>
          i.receipt &&
          i.receipt.sourceId === source.id &&
          i.status !== "missing" &&
          // A lone "," or "-" is nothing to point at.
          /[\p{L}\p{N}]/u.test(i.receipt.quote),
      )
      .map((i) => ({
        start: i.receipt!.start,
        end: i.receipt!.end,
        id: i.id,
        status: i.status,
      }));
    const cuts = new Set<number>([0, source.text.length]);
    for (const m of marks) {
      cuts.add(m.start);
      cuts.add(m.end);
    }
    const points = [...cuts].sort((a, b) => a - b);
    const out: {
      text: string;
      status?: Item["status"];
      id?: string;
      sel: boolean;
    }[] = [];
    for (let k = 0; k < points.length - 1; k++) {
      const [a, b] = [points[k], points[k + 1]];
      const covering = marks.filter((m) => m.start <= a && m.end >= b);
      const pick =
        covering.find((m) => m.id === selected) ??
        covering.find((m) => m.status === "unclear") ??
        covering[0];
      out.push({
        text: source.text.slice(a, b),
        status: pick?.status,
        id: pick?.id,
        sel: covering.some((m) => m.id === selected),
      });
    }
    return out;
  }, [analysis.items, source, selected]);

  return (
    <div
      id={`src-${source.id}`}
      className="rounded-[26px] border border-line bg-white p-6"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">
          {source.kind === "text"
            ? "What the client said"
            : source.kind === "audio"
              ? `Voice note · ${source.name}`
              : source.name}
        </h2>
        <span className="font-mono text-xs text-ink-3">
          {sourceTag(source)}
        </span>
      </div>
      {source.kind === "audio" && (
        <VoicePlayer
          source={source}
          className="mb-3"
          onMark={onSelect}
          marks={analysis.items.flatMap((i) => {
            if (!i.receipt || i.receipt.sourceId !== source.id || i.status === "missing") return [];
            const t = momentAt(source, i.receipt.start);
            return t === null ? [] : [{ id: i.id, t, tone: i.status === "confirmed" ? ("confirmed" as const) : ("unclear" as const), label: i.title }];
          })}
        />
      )}
      <p className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-[19px] leading-[1.75]">
        {segments.map((s, k) =>
          s.id ? (
            // A span, not a <button>: buttons never wrap their text, which pushed long
            // highlights past the edge of phone screens.
            <span
              key={k}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(s.id!)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(s.id!);
                }
              }}
              className={`cursor-pointer rounded-md px-0.5 transition-colors [box-decoration-break:clone] ${
                s.status === "confirmed"
                  ? s.sel
                    ? "bg-[#9fe3b8] dark:text-[#121212]"
                    : "bg-ok-mark"
                  : s.sel
                    ? "mark-unclear bg-[#ffd66b] dark:text-[#121212]"
                    : "mark-unclear bg-warn-mark"
              } ${s.sel ? "ring-2 ring-ink" : ""}`}
            >
              {s.status === "confirmed"
                ? s.text
                : // Joining words inside a flagged phrase ("clean and fresh") are not flagged themselves.
                  s.text.split(/(\s+(?:and|or|but|aur|ya|lekin|&)\s+|,\s*)/i).map((part, j) =>
                    j % 2 ? (
                      <span key={j} className="no-squiggle">
                        {part}
                      </span>
                    ) : (
                      part
                    ),
                  )}
            </span>
          ) : (
            <span key={k}>{s.text}</span>
          ),
        )}
      </p>
      <div className="mt-4 flex flex-wrap gap-4 border-t border-line-2 pt-3 text-[13px] text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded bg-ok-mark" /> Confirmed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="mark-unclear">abc</span> Unclear
        </span>
        <span>Tap a highlight or card to match them</span>
      </div>
    </div>
  );
}

/** Questions the client asked: not decisions, but each needs an answer, so the reply says so. */
function ClientAsks({ asks, inBrief }: { asks?: Analysis["clientAsks"]; inBrief?: boolean }) {
  if (!asks?.length) return null;
  return (
    <section aria-labelledby={inBrief ? "asks-brief" : "asks-review"} data-client-asks className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4">
      <h3 id={inBrief ? "asks-brief" : "asks-review"} className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-3">
        The client asked {asks.length === 1 ? "you" : `you ${asks.length} things`}
      </h3>
      <ul className="flex flex-col gap-1.5">
        {asks.map((q) => (
          <li key={`${q.sourceId}-${q.start}`} className="text-[15px] leading-snug">
            “{q.quote}”
          </li>
        ))}
      </ul>
      <p className="text-[13px] text-ink-3">Not a decision to settle, so it isn’t scored. The reply tells the client you’ll answer it with the final brief.</p>
    </section>
  );
}

function TensionCard({ t }: { t: Tension }) {
  return (
    <motion.div
      initial={{ y: 8 }}
      animate={{ y: 0 }}
      className="flex gap-3.5 rounded-[22px] border border-[#f2d78a] dark:border-[#5c4a14] bg-[#fff8e1] dark:bg-[#231b05] px-5 py-4"
    >
      <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
      <div className="flex flex-col gap-1.5">
        <div className="font-semibold text-[#6b3e00] dark:text-[#ffd66b]">
          Two phrases pull in different directions
        </div>
        <div className="text-sm leading-relaxed text-[#5a3a05] dark:text-[#f3e2b0]">
          <span className="rounded bg-warn-bg px-1.5 py-0.5 font-mono">
            “{t.a.quote}”
          </span>{" "}
          and{" "}
          <span className="rounded bg-warn-bg px-1.5 py-0.5 font-mono">
            “{t.b.quote}”
          </span>
          . {t.why}
        </div>
      </div>
    </motion.div>
  );
}

/* ---------------- Brief tab ---------------- */

const sameReceipt = (
  a: { sourceId: string; start: number; end: number },
  b: { sourceId: string; start: number; end: number },
) => a.sourceId === b.sourceId && a.start === b.start && a.end === b.end;

function editField(f: BriefField, text: string, kept: number[]): BriefField {
  const receipts = kept.map((i) => f.sourceReceipts[i]).filter(Boolean);
  const untouched =
    text === f.original && receipts.length === f.sourceReceipts.length;
  return {
    ...f,
    value: text,
    receipts,
    status: untouched
      ? f.original
        ? "confirmed"
        : "tbc"
      : text.trim()
        ? "user"
        : "tbc",
  };
}

function BriefTab({
  onNext,
  onGoStep,
  seen,
  onViewPlan,
  openCount,
  brief,
  sources,
  asks,
  onBrief,
  copy,
  copied,
  notify,
  deep,
  shared,
}: {
  deep?: Draft["deep"];
  /** Sentences this request shares with the others split from the same message. */
  shared?: string[];
  notify: (message: string, ms?: number) => void;
  onViewPlan?: () => void;
  onNext: () => void;
  onGoStep: (k: number) => void;
  seen: number[];
  openCount: number;
  brief: Brief;
  sources: SourceDoc[];
  asks: Record<string, string>;
  onBrief: (b: Brief) => void;
  copy: (t: string, label: string) => void;
  copied: string | null;
}) {
  const [showReceipts, setShowReceipts] = useState(true);
  const assumed = deep?.checks.filter((c) => c.status === "assumed") ?? [];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <article
        className={`print-card flex w-full flex-col gap-6 rounded-[28px] border border-line bg-white p-6 sm:p-10 ${showReceipts ? "" : "hide-receipts"}`}
      >
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2 rounded-full bg-lime-soft px-3 py-1.5 text-[13px] font-semibold text-[#3b4a00]">
            <CheckIcon className="h-3.5 w-3.5" />{" "}
            {assumed.length ? "Confirmed points, with assumptions kept apart" : "Built only from confirmed points"}
          </span>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showReceipts}
              onChange={(e) => setShowReceipts(e.target.checked)}
              className="h-4 w-4 accent-ink"
            />
            Show receipts
          </label>
        </div>
        <div>
          <h2 className="font-display text-4xl font-[750] leading-tight tracking-tight">
            {brief.title}
          </h2>
          <p className="no-print mt-2 text-[15px] text-ink-3">
            Click any field to edit. Green chips are the client’s exact words;
            delete one if it doesn’t apply. Dotted fields wait for the client’s
            answer.
          </p>
        </div>

        {brief.deliverables.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">
              What gets delivered · tick off as you build
            </h3>
            {brief.deliverables.map((d) => (
              <label
                key={d.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-line-2 px-4 py-3"
              >
                <input
                  type="checkbox"
                  checked={d.done}
                  onChange={(e) =>
                    onBrief({
                      ...brief,
                      deliverables: brief.deliverables.map((x) =>
                        x.id === d.id ? { ...x, done: e.target.checked } : x,
                      ),
                    })
                  }
                  className="h-5 w-5 accent-ink"
                />
                <span
                  className={`flex-1 text-[17px] first-letter:uppercase ${d.done ? "text-ink-3 line-through" : ""}`}
                >
                  {deliverableName(d)}
                </span>
                {d.receipt && (
                  <span className="receipt-chip">“{d.receipt.quote}”</span>
                )}
              </label>
            ))}
          </section>
        )}

        <section className="grid gap-3 sm:grid-cols-2">
          {brief.fields
            .filter((f) => !isInChecklist(brief, f))
            .map((f) => (
              <motion.div
                layout
                key={f.key}
                className={`flex flex-col gap-1.5 rounded-2xl p-4 transition-colors ${
                  f.status === "tbc"
                    ? "fog border-[1.5px] border-dashed border-[#b9bcc2] dark:border-[#3d3f46]"
                    : "border border-line bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`f-${f.key}`}
                    className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-3"
                  >
                    {f.label}
                  </label>
                  {f.status === "user" && (
                    <span className="rounded-md bg-lime-soft px-2 py-0.5 text-xs font-semibold text-[#3b4a00]">
                      set by you
                    </span>
                  )}
                  {f.status !== "user" && shared?.length && f.sourceReceipts.some((r) => shared.some((t) => t.includes(r.quote))) ? (
                    <span data-shared className="rounded-md bg-paper px-2 py-0.5 text-xs font-semibold text-ink-2" title="Said once for every request in the message">
                      shared
                    </span>
                  ) : null}
                </div>
                <FieldEditor
                  key={`${f.key}|${f.original}|${f.sourceReceipts.length}`}
                  id={`f-${f.key}`}
                  label={f.label}
                  value={f.value}
                  chips={f.sourceReceipts
                    .map((r, index) => ({ r, index }))
                    .filter(({ r }) =>
                      f.receipts.some((k) => sameReceipt(k, r)),
                    )
                    .map(({ r, index }) => ({
                      quote: r.quote,
                      source: sources.length > 1 ? sourceLabel(sources, r) : "",
                      index,
                    }))}
                  onChange={(text, kept) =>
                    onBrief({
                      ...brief,
                      fields: brief.fields.map((x) =>
                        x.key === f.key ? editField(x, text, kept) : x,
                      ),
                    })
                  }
                />
                {f.status === "tbc" && !f.value.trim() && f.conflict && f.conflict.length > 1 && (
                  <p className="rounded-lg bg-warn-bg px-2.5 py-1.5 text-[13px] font-medium leading-snug text-warn">
                    The message gives {f.conflict.length} different {f.key === "budget" ? "budgets" : "deadlines"}: {f.conflict.join(" and ")}. Neither is used until the client says which.
                  </p>
                )}
                {f.status === "tbc" && asks[f.key] && (
                  <p className="no-print text-[13px] leading-snug text-ink-3">
                    Ask: {asks[f.key]}
                  </p>
                )}
              </motion.div>
            ))}
        </section>

        {deep && deep.checks.length > 0 && (
          <section aria-labelledby="extra-checks" data-brief-extra className="flex flex-col gap-2">
            <h3 id="extra-checks" className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">
              Full brief · extra checks
            </h3>
            <ul className="grid gap-2 sm:grid-cols-2">
              {deep.checks.filter((c) => c.status !== "assumed").map((c) => (
                <li key={c.id} className={`flex flex-col gap-1 rounded-2xl p-4 ${c.status === "ask" ? "fog border-[1.5px] border-dashed border-[#b9bcc2] dark:border-[#3d3f46]" : "border border-line bg-white"}`}>
                  <span className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-3">{c.label}</span>
                  <span className="text-[15px]">
                    {c.status === "found" ? (c.receipt ? <span className="receipt-chip">“{c.receipt.quote}”</span> : c.note) : <span className="tbc">To be confirmed</span>}
                  </span>
                  {c.status === "ask" && <span className="no-print text-[13px] leading-snug text-ink-3">Ask: {c.question}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Not from the client: safe defaults, kept apart so the brief never passes them off as confirmed. */}
        {assumed.length > 0 && (
          <section aria-labelledby="assumed-title" data-brief-assumed className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dashed border-warn/50 bg-warn-bg/40 p-4">
            <h3 id="assumed-title" className="text-xs font-semibold uppercase tracking-[0.05em] text-warn">
              Assumed, check with the client
            </h3>
            <ul className="flex flex-col gap-1.5">
              {assumed.map((c) => (
                <li key={c.id} className="text-[15px] leading-snug">
                  <span className="font-semibold">{c.label}:</span> {c.note}
                </li>
              ))}
            </ul>
            <p className="text-[13px] text-ink-3">The client didn’t say. These are the app’s defaults, not their words.</p>
          </section>
        )}

        <ClientAsks asks={brief.clientAsks} inBrief />

        {(brief.contacts?.length ?? 0) > 0 && (
          <section aria-labelledby="contacts-title" className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4">
            <h3 id="contacts-title" className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-3">
              Contact details
            </h3>
            <ul className="flex flex-wrap gap-2">
              {brief.contacts!.map((c) => (
                <li key={`${c.kind}-${c.value}`} className="rounded-xl bg-paper px-3 py-1.5 text-[15px]">
                  <span className="text-ink-3">{c.kind === "phone" ? "Phone" : c.kind === "email" ? "Email" : "UPI"}:</span>{" "}
                  <span className="font-mono">{c.value}</span>
                </li>
              ))}
            </ul>
            <p className="text-[13px] text-ink-3">From the request. Kept out of the brief and the questions; the reply uses them to address the message.</p>
          </section>
        )}

        <p className="border-t border-line-2 pt-4 text-[13px] text-ink-3">
          {assumed.length
            ? "Every field comes from the client’s words; only the block marked Assumed is a default, to check with them. Fields marked To be confirmed stay open until the client answers."
            : "Nothing here was added by guessing. Fields marked To be confirmed stay open until the client answers."}
        </p>
        <div className="no-print flex flex-wrap gap-2">
          <button
            onClick={() =>
              copy(
                briefToText(brief, sources, showReceipts, asks, deep),
                "Brief copied",
              )
            }
            className="flex min-h-11 items-center gap-2 rounded-2xl bg-ink px-5 text-sm font-semibold text-white"
          >
            {copied === "Brief copied" ? (
              <CheckIcon className="h-4 w-4" />
            ) : (
              <CopyIcon className="h-4 w-4" />
            )}
            {copied === "Brief copied" ? "Copied" : "Copy brief"}
          </button>
          <button
            onClick={() => {
              // The print window is the browser's own: say what to pick in it, then what happened.
              notify("Opening the print window: choose “Save as PDF” as the printer.", 6000);
              setTimeout(() => {
                window.print();
                notify("Print window closed. If you chose Save as PDF, the brief is saved where you picked.", 5000);
              }, 400);
            }}
            className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-white px-5 text-sm font-medium"
          >
            <PrintIcon className="h-4 w-4" /> Save as PDF
          </button>
        </div>
      </article>
      <NextStep
        seen={seen}
        onGo={onGoStep}
        step={1}
        title={
          openCount > 0
            ? `${openCount} question${openCount > 1 ? "s" : ""} to send before you start`
            : "Nothing left to ask"
        }
        body={
          openCount > 0
            ? "Fields marked To be confirmed stay open until the client answers. The questions are ready to send."
            : "Every key decision is confirmed. You can start the work."
        }
        action="Go to questions"
        onAction={onNext}
        secondary={onViewPlan ? { label: "View plan", onClick: onViewPlan } : undefined}
      />
    </div>
  );
}

/* ---------------- Questions tab ---------------- */

const PRIORITY_STYLE: Record<Question["priority"], [string, string]> = {
  blocker: ["Blocker", "bg-[#ff8a65]"],
  important: ["Important", "bg-[#ffd66b]"],
  nice: ["Good to know", "bg-[#c9cbc4]"],
};

function QuestionsTab({
  questions,
  onQuestions,
}: {
  questions: Question[];
  onQuestions: (q: Question[]) => void;
}) {
  // The last question removed, and where it was, so one tap puts it back. It stays until dismissed
  // (or another is removed, or the step is left): a timer took it away while people were reading.
  const [removed, setRemoved] = useState<{ q: Question; at: number } | null>(null);
  const remove = (q: Question, at: number) => {
    onQuestions(questions.filter((x) => x.id !== q.id));
    setRemoved({ q, at });
  };
  const undo = () => {
    if (!removed) return;
    const next = [...questions];
    next.splice(Math.min(removed.at, next.length), 0, removed.q);
    onQuestions(next);
    setRemoved(null);
  };
  return (
    <section className="panel flex flex-col gap-4 rounded-[28px] bg-ink p-6 text-white sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-3xl font-bold tracking-tight">
          Ask the client
        </h2>
        <span className="text-sm text-[#b8bbc2]">
          numbered as in the review · edit, then send below
        </span>
      </div>
      {questions.length === 0 && (
        <p className="text-[#d4d6db]">
          Nothing to ask: every key decision is confirmed.
        </p>
      )}
      <ol className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {questions.map((q, i) => (
            <motion.li
              layout
              key={q.id}
              // Undo can bring back a question that is still leaving: reset everything its exit changed.
              initial={false}
              animate={{ y: 0, x: 0, opacity: 1 }}
              exit={{ opacity: 0, x: -20, transition: { duration: 0.15 } }}
              className="flex gap-3 rounded-2xl bg-[#1e1f23] p-3.5"
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold text-ink ${PRIORITY_STYLE[q.priority][1]}`}
              >
                {questionNumber(q, i)}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <label htmlFor={`q-${q.id}`} className="sr-only">
                  Question {questionNumber(q, i)}
                </label>
                <textarea
                  id={`q-${q.id}`}
                  rows={Math.max(2, Math.ceil(q.text.length / 34))} // fallback where CSS field-sizing is unsupported (Safari, Firefox)
                  value={q.text}
                  onChange={(e) =>
                    onQuestions(
                      questions.map((x) =>
                        x.id === q.id ? { ...x, text: e.target.value } : x,
                      ),
                    )
                  }
                  className="resize-none bg-transparent text-[15px] leading-snug text-white outline-none [field-sizing:content]"
                />
                <span className="text-xs text-[#b8bbc2]">
                  {PRIORITY_STYLE[q.priority][0]} ·{" "}
                  {/^not mentioned$/i.test(q.from) ? (
                    "missing from the request"
                  ) : q.point?.startsWith("deep:") ? (
                    "Full brief · extra check"
                  ) : (
                    <span className="font-mono">from {q.from}</span>
                  )}
                </span>
              </div>
              <button
                onClick={() => remove(q, i)}
                aria-label={`Remove question ${questionNumber(q, i)}`}
                className="flex h-10 w-10 items-center justify-center self-start rounded-lg text-[#b8bbc2] hover:bg-[#2a2b2f] hover:text-white"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      {removed && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#2a2b2f] py-2 pl-4 pr-2 text-sm text-[#d4d6db]"
        >
          <span>
            Question removed. It won’t be sent, and the plan stops waiting on {removed.q.from === "Not mentioned" ? "that topic" : "it"}.
          </span>
          <span className="flex items-center gap-1">
            <button onClick={undo} className="min-h-9 rounded-full bg-lime px-4 font-semibold text-ink">
              Undo
            </button>
            <button onClick={() => setRemoved(null)} aria-label="Dismiss" className="grid h-9 w-9 place-items-center rounded-full text-[#d4d6db] hover:bg-white/10">
              <XIcon className="h-4 w-4" />
            </button>
          </span>
        </div>
      )}
    </section>
  );
}

/** Clipboard API first; falls back to a hidden textarea where the API is blocked (embedded views, older browsers). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
