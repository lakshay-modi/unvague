"use client";

import type { PlanSettings } from "./plan";
import type { AiReply, ReplyLang, ReplyStyle } from "./reply";
import { createStore, del, entries, get, set } from "idb-keyval";
import type { Brief } from "./engine/brief";
import { countsOf, pointsOf, questionsOf } from "./engine/points";
import type { Analysis, Question, SourceDoc } from "./engine/types";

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
}

export interface ReplyState {
  clientName?: string;
  style?: ReplyStyle;
  lang?: ReplyLang;
  /** Per style: the AI's checked parts (names are added live), or the text as the user edited it. */
  drafts?: Partial<Record<ReplyStyle, { by: "ai" | "edited"; parts?: AiReply; text?: string; subject?: string; basis: string }>>;
}

let store: ReturnType<typeof createStore> | null = null;
function db() {
  if (!store) store = createStore("unvague", "drafts");
  return store;
}

export async function saveDraft(d: Draft): Promise<void> {
  try {
    await set(d.id, { ...d, updatedAt: Date.now() }, db());
  } catch {
    /* storage can be unavailable (private mode); drafts are a convenience */
  }
}

/** Drafts saved by older versions lack newer brief fields; fill them in so every screen can open them. */
export function upgrade(d: Draft): Draft {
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

export async function listDrafts(): Promise<Draft[]> {
  try {
    const all = await entries<string, Draft>(db());
    return all
      .map(([, d]) => upgrade(d))
      .sort((a, b) => b.updatedAt - a.updatedAt);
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
