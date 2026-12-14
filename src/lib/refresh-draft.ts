import { withDeepQuestions } from "@/components/FullBrief";
import { ENGINE_VERSION, type Draft } from "./drafts";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief, nameSharedBudget } from "./engine/brief";
import { freshTitle } from "./engine/requests";

const dayOf = (t: number) => new Date(t).toDateString();

/** When a draft was last read: relative deadlines ("in 10 days") count from that day. */
export const readDay = (d: Pick<Draft, "readAt" | "createdAt">) => new Date(d.readAt ?? d.createdAt);

/**
 * A draft saved by an older version of the rules, or read on an earlier day, is out of date: its
 * points, questions and "within 10 days" dates must be worked out again before it is shown.
 */
export function isStale(d: Draft, now = Date.now()): boolean {
  return d.engine !== ENGINE_VERSION || dayOf(d.readAt ?? d.createdAt) !== dayOf(now);
}

/**
 * Whether the draft can be worked out again here, without the AI: it was read by the rules alone
 * (sample projects), or the AI's answer was saved with it. Otherwise it is read again in full.
 */
export function refreshableHere(d: Draft): boolean {
  return d.ai !== undefined || !d.analysis.usedAI;
}

/**
 * The same request worked out again with today's rules and today's date. Kept: anything the user
 * typed into the brief, edited question wording, ticked deliverables, the plan, the reply and Go deeper.
 */
export function refreshDraft(d: Draft, now = Date.now()): Draft {
  const today = new Date(now);
  const analysis = buildAnalysis(d.sources, d.ai ?? null, d.maskMap ?? {}, d.analysis.aiNote, today);
  const rebuilt = nameSharedBudget(buildBrief(analysis, today), d.sharedWith);
  const done = new Set(d.brief.deliverables.filter((x) => x.done).map((x) => x.id));
  const edited = (q: { from: string; priority: string }) => d.questions.find((o) => o.from === q.from && o.priority === q.priority && o.original !== undefined && o.text !== o.original);
  return {
    ...d,
    // The title is worked out again too, on the home list and the review alike.
    title: freshTitle(d.title, d.sources),
    analysis,
    brief: {
      ...rebuilt,
      fields: rebuilt.fields.map((f) => d.brief.fields.find((o) => o.key === f.key && o.status === "user") ?? f),
      deliverables: rebuilt.deliverables.map((x) => ({ ...x, done: done.has(x.id) })),
    },
    questions: withDeepQuestions(
      { analysis, questions: [] },
      d.deep,
      analysis.questions.map((q) => {
        const old = edited(q);
        return old ? { ...q, text: old.text } : q;
      }),
    ),
    engine: ENGINE_VERSION,
    readAt: now,
  };
}
