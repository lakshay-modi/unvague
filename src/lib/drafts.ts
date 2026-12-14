"use client";

import type { PlanSettings } from "./plan";
import type { AiReply, ReplyLang, ReplyStyle, ReplyTone } from "./reply";
import { createStore, del, entries, get, set } from "idb-keyval";
import type { Brief } from "./engine/brief";
import type { Deep } from "./engine/deep";
import { countsOf, openInOrder, pointsOf, questionsOf } from "./engine/points";
import type { AiResult } from "./engine/analyze";
import type { Analysis, Question, SourceDoc } from "./engine/types";

/**
 * The version of the reading rules. A draft saved under another version is worked out again when
 * it opens, so a fix reaches drafts and sample projects saved before it.
 */
export const ENGINE_VERSION = "10.0";

export interface Draft {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  sources: SourceDoc[];
  analysis: Analysis;
  brief: Brief;
  questions: Question[];
  /** Build Timeline settings (start date, hours per week, edited hours). */
  plan?: PlanSettings;
  /** Ready-to-send reply: the client's name and the last draft per style. */
  reply?: ReplyState;
  /** Steps the user has opened (review, brief, questions, plan): only these get a tick. */
  seen?: string[];
  /** Go deeper: the Full brief's extra checks (the Quick check's points stay in analysis). */
  deep?: Deep;
  /** Sentences shared with the other requests split from the same message ("15k total"). */
  shared?: string[];
  /** Split from a longer message with one budget for every job: the other jobs' titles. */
  sharedWith?: string[];
  /** The rules version the draft was read with (see ENGINE_VERSION). */
  engine?: string;
  /** When it was last read: relative deadlines count from this day. */
  readAt?: number;
  /** The AI's answer and the masked words it saw, so the draft can be read again without the AI. */
  ai?: AiResult | null;
  maskMap?: Record<string, string>;
  /** The step the user was on last: a draft reopens there. */
  lastTab?: "review" | "brief" | "questions" | "plan";
}

export interface ReplyState {
  clientName?: string;
  style?: ReplyStyle;
  /** WhatsApp's language (defaults to the client's). */
  lang?: ReplyLang;
  /** The email's language: English unless the user picks Hinglish. */
  emailLang?: ReplyLang;
  /** Friendly, formal or short: by default, how the client wrote. */
  tone?: ReplyTone;
  /** The user asked the AI to write the reply: a new tone, channel or language is written by it too. */
  useAi?: boolean;
  /** Per style: the AI's checked parts (names are added live), or the text as the user edited it. */
  drafts?: Partial<Record<ReplyStyle, { by: "ai" | "edited"; parts?: AiReply; text?: string; subject?: string; basis: string; variant?: number }>>;
}

let store: ReturnType<typeof createStore> | null = null;
function db() {
  if (!store) store = createStore("unvague", "drafts");
  return store;
}

/** Saves a draft; `touch` false keeps its place in the list (a new title is not new work). */
export async function saveDraft(d: Draft, touch = true): Promise<void> {
  try {
    await set(d.id, touch ? { ...d, updatedAt: Date.now() } : d, db());
  } catch {
    /* storage can be unavailable (private mode); drafts are a convenience */
  }
}

/** Drafts saved by older versions lack newer brief fields; fill them in so every screen can open them. */
export function upgrade(d: Draft): Draft {
  // Titles are never numbered: an old "Website for the gym (2)" reads as "Website for the gym".
  d.title = plainTitle(d.title);
  d.brief.fields = d.brief.fields.map((f) => ({
    ...f,
    original: f.original ?? (f.status === "confirmed" ? f.value : ""),
    sourceReceipts: f.sourceReceipts ?? f.receipts ?? [],
  }));
  d.brief.deliverables = d.brief.deliverables ?? [];
  d.questions = d.questions ?? [];
  // Drafts from before one-question-per-point could ask about one decision twice. Rebuild
  // their questions from the points, keeping any wording the user already edited.
  if (d.analysis && !d.questions.some((q) => q.point)) {
    let n = 0;
    const fresh = questionsOf(pointsOf(d.analysis), (p) => `${p}_up_${n++}`);
    // Match on the quotes asked about; old conflict questions had their own priority.
    const reuse = (q: Question) => d.questions.find((o) => o.from === q.from);
    d.questions = fresh.map((q) => {
      const old = reuse(q);
      return old ? { ...q, text: old.text } : q;
    });
    const points = pointsOf(d.analysis);
    const c = countsOf(points);
    d.analysis = { ...d.analysis, questions: fresh, clarity: { settled: c.settled, total: c.total } };
  }
  // Drafts from before stable numbers: each question takes its point's place in the review.
  if (d.analysis && d.questions.some((q) => q.n == null)) {
    const order = openInOrder(pointsOf(d.analysis)).map((p) => p.key);
    d.questions = d.questions.map((q, i) => {
      const at = q.point ? order.indexOf(q.point) : -1;
      return q.n != null ? q : { ...q, n: at >= 0 ? at + 1 : i + 1 };
    });
  }
  return d;
}

export async function loadDraft(id: string): Promise<Draft | undefined> {
  try {
    const d = await get<Draft>(id, db());
    return d ? upgrade(d) : undefined;
  } catch {
    return undefined;
  }
}

/** What a request says, ignoring spacing: the same words read twice are the same request. */
export function requestKey(sources: { text: string }[]): string {
  return sources.map((s) => s.text.replace(/\s+/g, " ").trim().toLowerCase()).filter(Boolean).join("\n");
}

/**
 * The newest saved draft of the same request, if any. Reading a request again updates that
 * draft instead of piling up copies with different scores.
 */
/**
 * How alike two requests are by their words, from 0 to 1. An edit of a request (a date changed, a
 * line added) stays well above half; a different client's request falls far below.
 */
export function likeness(a: string, b: string): number {
  const words = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / (A.size + B.size - both);
}

export function sameRequest(drafts: Draft[], sources: { text: string }[]): Draft | undefined {
  const key = requestKey(sources);
  return key ? drafts.find((d) => requestKey(d.sources) === key) : undefined;
}

/** A title without the " (2)" an older version numbered repeats with. */
export function plainTitle(title: string): string {
  return title.replace(/\s+\(\d+\)$/, "");
}

/**
 * A title for a new draft, never numbered ("Website for the gym (2)" reads like a mistake). When
 * another draft already has it, the more specific name is used if one is given ("Website for Iron
 * Temple Fitness"); otherwise the same title stands, as a re-read of the same request should.
 */
export function distinctTitle(title: string, drafts: Pick<Draft, "id" | "title">[], self?: string, specific?: string): string {
  const plain = plainTitle(title);
  const taken = new Set(drafts.filter((d) => d.id !== self).map((d) => plainTitle(d.title).toLowerCase()));
  if (!taken.has(plain.toLowerCase())) return plain;
  return specific && !taken.has(specific.toLowerCase()) ? specific : plain;
}

/** The same text saved twice (a double click, samples loaded again) is listed once: the newest. */
export function uniqueDrafts<T extends Pick<Draft, "sources">>(newestFirst: T[]): T[] {
  const seen = new Set<string>();
  return newestFirst.filter((d) => {
    const key = requestKey(d.sources ?? []);
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function listDrafts(): Promise<Draft[]> {
  try {
    const all = await entries<string, Draft>(db());
    return uniqueDrafts(all.map(([, d]) => upgrade(d)).sort((a, b) => b.updatedAt - a.updatedAt));
  } catch {
    return [];
  }
}

export async function deleteDraft(id: string): Promise<void> {
  try {
    await del(id, db());
  } catch {
    /* ignore */
  }
}
