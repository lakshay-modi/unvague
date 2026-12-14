"use client";

import { motion } from "motion/react";
import { useMemo } from "react";
import type { Draft } from "@/lib/drafts";
import { questionNumber } from "@/lib/engine/points";
import {
  isHoliday,
  buildPlan,
  canPlan,
  defaultSettings,
  planToIcs,
  planToText,
  toISO,
  type PlanSettings,
} from "@/lib/plan";
import { AlertIcon, CheckIcon, CopyIcon } from "./icons";

const fmt = (d: Date) =>
  d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
/** Adds the year when it isn't the plan's own year, e.g. a Diwali deadline next year. */
const fmtFar = (d: Date, ref: Date) =>
  d.getFullYear() === ref.getFullYear()
    ? fmt(d)
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const DAY = 86_400_000;

export function PlanTab({
  draft,
  onPlan,
  onAsk,
  copy,
  copied,
  notify,
}: {
  notify?: (message: string, ms?: number) => void;
  draft: Draft;
  onPlan: (s: PlanSettings) => void;
  onAsk: () => void;
  copy: (t: string, label: string) => void;
  copied: string | null;
}) {
  const settings = draft.plan ?? defaultSettings();
  const readAt = draft.readAt ?? draft.createdAt;
  const plan = useMemo(
    () =>
      buildPlan(
        draft.brief,
        draft.questions,
        draft.analysis.projectType,
        settings,
        new Date(readAt),
        draft.analysis.variant,
      ),
    [
      draft.brief,
      draft.questions,
      draft.analysis.projectType,
      settings,
      readAt,
      draft.analysis.variant,
    ],
  );
  const set = (patch: Partial<PlanSettings>) =>
    onPlan({ ...settings, ...patch });
  const first = plan.rows[0]?.start ?? new Date();
  // The timeline runs to the later of the finish and the deadline, so the deadline is always on it.
  const last =
    plan.deadline && plan.deadline > plan.end && plan.deadline.getTime() - plan.end.getTime() < 120 * DAY
      ? plan.deadline
      : plan.end;
  const span = Math.max(1, (last.getTime() - first.getTime()) / DAY + 1);
  const deadlineAt =
    plan.deadline && plan.deadline >= first && plan.deadline <= last
      ? (((plan.deadline.getTime() - first.getTime()) / DAY + 1) / span) * 100
      : null;
  const late = new Set(plan.late);
  // Confirmed points the plan is built from, so it is clear what fed it.
  const fedBy = draft.brief.fields.filter(
    (f) => f.status !== "tbc" && f.value.trim() && ["deadline", "budget", "scope", "platform", "content"].includes(f.key),
  );
  const startsLater =
    !!plan.rows[0] && toISO(plan.rows[0].start) !== settings.start;
  const deadlineQ = draft.questions.findIndex(
    (q) => q.decisionKey === "deadline",
  );

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([planToIcs(draft.title, plan)], { type: "text/calendar" }),
    );
    const a = document.createElement("a");
    a.href = url;
    // Named after the project, so several plans don't overwrite each other.
    const file = `${draft.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "work"}-plan.ics`;
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify?.(`Calendar file downloaded: ${file}. Open it to add the phases to your calendar.`, 5000);
  };

  // Too little is clear to plan honestly: no dated plan, only what is needed first.
  if (!canPlan(draft.analysis)) {
    const first = draft.questions.filter((q) => q.priority === "blocker").slice(0, 4);
    const need = first.length ? first : draft.questions.slice(0, 4);
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-5">
        <div data-plan-gate className="rounded-[28px] border border-line bg-white p-6 sm:p-8">
          <h2 className="font-display text-3xl font-bold tracking-tight">Work plan</h2>
          <p className="mt-2 max-w-xl text-[15px] text-ink-2">
            The request is too unclear to plan yet: any dates or hours now would be guesses. Once the client answers, the plan builds itself.
          </p>
          <h3 className="mt-5 font-semibold">Need these first:</h3>
          <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-[15px]">
            {need.map((q) => (
              <li key={q.id}>{q.text}</li>
            ))}
          </ol>
          <button type="button" onClick={onAsk} className="mt-5 flex min-h-11 items-center rounded-2xl bg-ink px-5 font-semibold text-white">
            Ask the client
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-5">
      <div className="rounded-[28px] border border-line bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight">
              Work plan
            </h2>
            <p className="mt-1 max-w-lg text-[15px] text-ink-2">
              Built from the confirmed brief. Change the start date, your hours
              per week, or any phase’s hours.
            </p>
          </div>
          <span className="rounded-full bg-warn-bg px-3 py-1.5 text-[13px] font-semibold text-warn">
            Your estimate, not the client’s words
          </span>
        </div>
        {(fedBy.length > 0 || draft.brief.deliverables.length > 0) && (
          <ul aria-label="Confirmed points this plan uses" className="mt-4 flex flex-wrap gap-2 text-[13px]">
            {draft.brief.deliverables.length > 0 && (
              <li className="rounded-full bg-ok-bg px-3 py-1 font-medium text-ok">{scheduledLabel(draft.brief.deliverables)}</li>
            )}
            {fedBy.map((f) => (
              <li key={f.key} className="rounded-full bg-ok-bg px-3 py-1 text-ok">
                <span className="font-semibold">{f.label}:</span> {f.value}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex flex-wrap gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Start date
            <input
              type="date"
              value={settings.start}
              onChange={(e) => e.target.value && set({ start: e.target.value })}
              className="min-h-11 rounded-xl border border-line bg-paper px-3 text-ink outline-none focus:border-ink"
            />
            {startsLater && (
              <span className="text-xs font-normal text-ink-3">
                {(() => {
                  const [y, m, d] = settings.start.split("-").map(Number);
                  return isHoliday(new Date(y, m - 1, d)) ? "A public holiday" : "A weekend";
                })()}
                , so work starts{" "}
                {first.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
              </span>
            )}
          </label>
          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <span id="hpw-label">Hours per week</span>
            <div
              className="flex items-center gap-1"
              role="group"
              aria-labelledby="hpw-label"
            >
              <button
                onClick={() =>
                  set({ hoursPerWeek: Math.max(2, settings.hoursPerWeek - 2) })
                }
                aria-label="Fewer hours per week"
                className="h-11 w-11 rounded-xl border border-line text-lg hover:border-ink"
              >
                −
              </button>
              <input
                type="number"
                min={1}
                max={80}
                value={settings.hoursPerWeek}
                onChange={(e) =>
                  set({
                    hoursPerWeek: Math.min(
                      80,
                      Math.max(1, Number(e.target.value) || 1),
                    ),
                  })
                }
                aria-label="Hours per week"
                className="h-11 w-20 rounded-xl border border-line bg-paper text-center text-ink outline-none focus:border-ink"
              />
              <button
                onClick={() =>
                  set({ hoursPerWeek: Math.min(80, settings.hoursPerWeek + 2) })
                }
                aria-label="More hours per week"
                className="h-11 w-11 rounded-xl border border-line text-lg hover:border-ink"
              >
                +
              </button>
            </div>
          </div>
          {Object.keys(settings.hours).length > 0 && (
            <button
              onClick={() => set({ hours: {} })}
              className="self-end text-sm font-medium text-ink-2 underline underline-offset-2 hover:text-ink"
            >
              Reset hours
            </button>
          )}
        </div>
      </div>

      {/* Summary */}
      <div className="panel relative isolate flex flex-wrap items-center gap-x-8 gap-y-3 overflow-hidden rounded-[26px] bg-ink px-6 py-5 text-white">
        <div>
          <div className="font-display text-4xl font-[750] tracking-tight text-lime">
            {plan.totalHours} h
          </div>
          <div className="text-sm text-[#b8bbc2]">total work</div>
        </div>
        <div>
          <div className="font-display text-4xl font-[750] tracking-tight">
            {fmt(plan.end)}
          </div>
          <div className="text-sm text-[#b8bbc2]">
            finishes, at {settings.hoursPerWeek} h a week
          </div>
        </div>
        <div role="status" className="flex min-w-[240px] flex-1 flex-col gap-2">
          {plan.deadlines && (
            <p className="rounded-2xl bg-[#3a2c10] px-4 py-3 text-[15px] text-[#ffe2a8]">
              <strong className="font-semibold text-white">Two deadlines in the request:</strong>{" "}
              {plan.deadlines.map((d) => fmtFar(d, first)).join(" and ")}. Checked against the earlier one until the client says which applies
              {deadlineQ >= 0 ? ` (question ${questionNumber(draft.questions[deadlineQ], deadlineQ)})` : ""}.
            </p>
          )}
          {plan.fit && plan.deadline ? (
            plan.fit.ok ? (
              <p className="flex items-start gap-2 rounded-2xl bg-[#133722] px-4 py-3 text-[15px] text-[#bff0d0]">
                <CheckIcon className="mt-1 h-4 w-4 shrink-0" />
                Fits {plan.deadlines ? "the earlier" : "the client’s"} deadline ({fmtFar(plan.deadline, first)}) with{" "}
                {plan.fit.days} working day{plan.fit.days === 1 ? "" : "s"} to
                spare.
              </p>
            ) : (
              <div className="flex flex-col gap-2 rounded-2xl bg-[#3a1616] px-4 py-3 text-[15px] text-[#ffc9c9]">
                <p className="flex items-start gap-2">
                  <AlertIcon className="mt-1 h-4 w-4 shrink-0" />
                  <span>
                    <strong className="font-semibold text-white">Overrun:</strong> misses {plan.deadlines ? "the earlier" : "the client’s"} deadline (
                    {fmtFar(plan.deadline, first)}) by {plan.fit.days || "less than 1"} working day
                    {plan.fit.days === 1 ? "" : "s"}
                    {late.size > 0 && `; ${late.size} ${late.size === 1 ? "phase runs" : "phases run"} past it`}.
                  </span>
                </p>
                {Number.isFinite(plan.fit.neededHoursPerWeek) && plan.fit.neededHoursPerWeek <= 80 ? (
                  <button
                    onClick={() => set({ hoursPerWeek: plan.fit!.neededHoursPerWeek })}
                    className="w-fit rounded-xl bg-white/10 px-3 py-1.5 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20"
                  >
                    Fit it: work {plan.fit.neededHoursPerWeek} h a week
                  </button>
                ) : (
                  <span className="text-sm">Even 80 h a week won’t fit. Ask the client for a later date.</span>
                )}
              </div>
            )
          ) : (
            <p className="rounded-2xl bg-[#2a2b2f] px-4 py-3 text-[15px] text-[#d4d6db]">
              The deadline isn’t confirmed, so there’s no fit check yet.
              {deadlineQ >= 0 && ` Ask question ${questionNumber(draft.questions[deadlineQ], deadlineQ)} first.`}
            </p>
          )}
        </div>
      </div>

      {/* Timeline */}
      <div className="rounded-[28px] border border-line bg-white p-4 sm:p-6">
        {/* The date scale has the bars' own width and columns, so the deadline label sits on the
            dashed line below it (it used to sit midway between the first and last dates). */}
        <div className="mb-2 grid grid-cols-[1fr_auto] gap-x-3 px-1 font-mono text-[11px] text-ink-3 sm:grid-cols-[minmax(0,15rem)_5.5rem_1fr]">
          <div className="relative col-span-2 h-9 sm:col-span-1 sm:col-start-3">
            <span className="absolute left-0 top-0">{fmt(first)}</span>
            <span className="absolute right-0 top-0">{fmt(last)}</span>
            {plan.deadline && (
              <span
                data-deadline-label
                className={`absolute bottom-0 whitespace-nowrap font-semibold ${plan.fit?.ok ? "text-ok" : "text-red-700 dark:text-red-300"}`}
                style={
                  deadlineAt !== null
                    ? {
                        left: `${Math.min(100, deadlineAt)}%`,
                        // Centred on the line; near an edge it hangs inwards so it stays on the card.
                        transform: `translateX(${deadlineAt > 85 ? "-100%" : deadlineAt < 15 ? "0" : "-50%"})`,
                      }
                    : { right: 0 }
                }
              >
                deadline {fmt(plan.deadline)}
              </span>
            )}
          </div>
        </div>
        <ol className="flex flex-col gap-2">
          {plan.rows.map((r) => {
            const left =
              ((r.start.getTime() - first.getTime()) / DAY / span) * 100;
            const width = Math.max(
              3,
              (((r.end.getTime() - r.start.getTime()) / DAY + 1) / span) * 100,
            );
            return (
              <li
                key={r.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-2xl px-1 py-1.5 sm:grid-cols-[minmax(0,15rem)_5.5rem_1fr]"
              >
                <span
                  className="flex min-w-0 items-center gap-2 text-[15px] font-medium"
                  title={r.label}
                >
                  <span className="truncate">{r.label}</span>
                  {late.has(r.id) && (
                    <span className="shrink-0 rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                      late
                    </span>
                  )}
                </span>
                <label className="flex items-center gap-1 text-sm text-ink-3">
                  <input
                    type="number"
                    min={0}
                    max={400}
                    value={r.hours}
                    onChange={(e) =>
                      set({
                        hours: {
                          ...settings.hours,
                          [r.id]: Math.max(
                            0,
                            Math.min(400, Number(e.target.value) || 0),
                          ),
                        },
                      })
                    }
                    aria-label={`Hours for ${r.label}`}
                    className="h-9 w-14 rounded-lg border border-line bg-paper text-center text-ink outline-none focus:border-ink"
                  />
                  h
                </label>
                <div className="relative col-span-2 h-8 rounded-lg bg-paper sm:col-span-1">
                  {deadlineAt !== null && (
                    <span
                      aria-hidden
                      data-deadline-line
                      className={`absolute inset-y-[-6px] z-10 w-0 border-l-2 border-dashed ${plan.fit?.ok ? "border-ok/70" : "border-red-500"}`}
                      style={{ left: `${Math.min(100, deadlineAt)}%` }}
                    />
                  )}
                  {(() => {
                    const w = Math.min(width, 100 - left);
                    const label = `${fmt(r.start)}${r.end.getTime() !== r.start.getTime() ? ` – ${fmt(r.end)}` : ""}`;
                    // Short bars can't fit their dates: show the dates beside the bar instead.
                    const narrow = w < 24;
                    const nearEnd = left + w > 70;
                    return (
                      <>
                        <motion.div
                          style={{
                            left: `${left}%`,
                            width: `${w}%`,
                            originX: 0,
                          }}
                          title={label}
                          className={`absolute inset-y-1 flex min-w-2 items-center overflow-hidden rounded-md px-2 font-mono text-[11px] font-medium ${late.has(r.id) ? "bg-red-500 text-white ring-2 ring-red-300 dark:ring-red-900" : r.build ? "bg-lime text-ink" : "bg-ink text-white"}`}
                        >
                          {!narrow && <span className="truncate">{label}</span>}
                        </motion.div>
                        {narrow && (
                          <span
                            className="absolute inset-y-0 flex items-center whitespace-nowrap px-1.5 font-mono text-[11px] text-ink-2"
                            style={
                              nearEnd
                                ? { right: `${100 - left}%` }
                                : { left: `${left + w}%` }
                            }
                          >
                            {label}
                          </span>
                        )}
                      </>
                    );
                  })()}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 px-1 text-[13px] text-ink-3">
          Monday to Friday. Lime bars are what the client confirmed (deliverables and features)
          {plan.deadline ? "; the dashed line is their deadline" : ""}
          {late.size > 0 ? "; red bars finish after it." : "."}
        </p>
      </div>

      {plan.blocked.length > 0 && (
        <div className="rounded-[24px] border border-dashed border-[#b9bcc2] bg-[#fafaf8] p-5 dark:border-[#3d3f46] dark:bg-[#141519]">
          <h3 className="font-display text-xl font-bold tracking-tight">
            Waiting on the client
          </h3>
          <p className="mt-1 text-sm text-ink-2">
            Not scheduled until answered, so nothing here is guessed.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {plan.blocked.map((b) => (
              <li key={b.label}>
                <button
                  onClick={onAsk}
                  title={b.ask}
                  className="rounded-full border border-line bg-white px-3 py-1.5 text-sm transition-colors hover:border-ink"
                >
                  {b.label}
                  {b.question && (
                    <span className="text-ink-3"> · question {b.question}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => copy(planToText(draft.title, plan), "Plan copied")}
          className="flex min-h-12 items-center gap-2 rounded-2xl bg-ink px-5 font-semibold text-white"
        >
          {copied === "Plan copied" ? (
            <CheckIcon className="h-4 w-4" />
          ) : (
            <CopyIcon className="h-4 w-4" />
          )}
          {copied === "Plan copied" ? "Copied" : "Copy plan"}
        </button>
        <button
          onClick={download}
          className="flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-white px-5 font-medium transition-colors hover:border-ink"
        >
          Add to calendar (.ics)
        </button>
      </div>
    </section>
  );
}

/**
 * What the plan schedules, named for what it is: a feature (membership booking) is not a
 * deliverable. "1 confirmed deliverable and 1 feature scheduled".
 */
export function scheduledLabel(lines: { key?: string }[]): string {
  const features = lines.filter((d) => d.key === "features").length;
  const deliverables = lines.length - features;
  const part = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const named = [deliverables && part(deliverables, "deliverable"), features && part(features, "feature")].filter(Boolean).join(" and ");
  return `${named.replace(/^(\d+)/, "$1 confirmed")} scheduled`;
}
