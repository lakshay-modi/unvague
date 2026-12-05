"use client";

import { createStore, del, entries, get, set } from "idb-keyval";
import type { Brief } from "./engine/brief";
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

export async function loadDraft(id: string): Promise<Draft | undefined> {
  try {
    const d = await get<Draft>(id, db());
    if (!d) return undefined;
    // Drafts saved before receipt chips existed: fill in the newer brief fields.
    d.brief.fields = d.brief.fields.map((f) => ({
      ...f,
      original: f.original ?? (f.status === "confirmed" ? f.value : ""),
      sourceReceipts: f.sourceReceipts ?? f.receipts ?? [],
    }));
    return d;
  } catch {
    return undefined;
  }
}

export async function listDrafts(): Promise<Draft[]> {
  try {
    const all = await entries<string, Draft>(db());
    return all.map(([, d]) => d).sort((a, b) => b.updatedAt - a.updatedAt);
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
