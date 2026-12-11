export type SourceKind = "text" | "pdf" | "image" | "docx" | "txt" | "audio";

export interface SourcePage {
  page: number;
  start: number;
  end: number;
}

export interface SourceDoc {
  id: string;
  name: string;
  kind: SourceKind;
  text: string;
  pages?: SourcePage[];
  /** Voice notes: when each stretch of the transcript was said (seconds), and the recording itself, kept only in this browser. */
  segments?: { start: number; end: number; text: string }[];
  /** Voice notes: when each word was said, for "said at" on every receipt. */
  words?: { start: number; word: string }[];
  /** Voice notes: the language the speech was written out in ("hi", "en"). */
  language?: string;
  audio?: Blob;
  duration?: number;
}

export type Status = "confirmed" | "unclear" | "missing";

export type DecisionKey =
  | "deliverable"
  | "scope"
  | "features"
  | "content"
  | "deadline"
  | "budget"
  | "style"
  | "platform"
  | "done"
  | "other";

export type ProjectType = "website" | "mobile_app" | "branding" | "content" | "other";

export type Origin = "rules" | "ai" | "user";

export interface Receipt {
  quote: string;
  sourceId: string;
  start: number;
  end: number;
  page?: number;
}

export interface Item {
  id: string;
  status: Status;
  decisionKey: DecisionKey;
  title: string;
  why?: string;
  question?: string;
  receipt?: Receipt;
  origin: Origin;
}

export interface Tension {
  id: string;
  a: Receipt;
  b: Receipt;
  why: string;
  question: string;
}

export type Priority = "blocker" | "important" | "nice";

export interface Question {
  id: string;
  text: string;
  priority: Priority;
  from: string;
  decisionKey: DecisionKey;
  /** The point this question settles (see points.ts); older drafts may not have it. */
  point?: string;
}

export interface Analysis {
  projectType: ProjectType;
  items: Item[];
  tensions: Tension[];
  questions: Question[];
  clarity: { settled: number; total: number };
  usedAI: boolean;
  aiNote?: string;
  droppedQuotes: number;
}
