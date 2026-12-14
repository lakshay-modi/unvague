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
  /** A pasted WhatsApp chat: who sent it ("Simran"), read before the names were taken off. */
  chatFrom?: string;
  /** Voice notes: the speech service wasn't sure of the words, so the user is asked to check them. */
  doubtful?: boolean;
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
  /** Rules only: which kind of vague word this is ("Timeline", "Look and feel"…). */
  term?: string;
}

export interface Tension {
  id: string;
  a: Receipt;
  b: Receipt;
  why: string;
  question: string;
}

export type Priority = "blocker" | "important" | "nice";

/** How a question is built: a vague word, a clash, two values, an AI-written point, or a missing decision. */
export type AskKind = "vague" | "tension" | "conflict" | "ai" | "missing";

export interface Question {
  id: string;
  text: string;
  priority: Priority;
  from: string;
  decisionKey: DecisionKey;
  /** The point this question settles (see points.ts); older drafts may not have it. */
  point?: string;
  /** Its number in the review ("numbered as in the review"): kept when other questions are removed. */
  n?: number;
  /** The text as first written, to tell whether the user has edited it. */
  original?: string;
  kind?: AskKind;
  term?: string;
  quotes?: string[];
}

export interface Analysis {
  projectType: ProjectType;
  items: Item[];
  tensions: Tension[];
  questions: Question[];
  clarity: { settled: number; total: number };
  usedAI: boolean;
  aiNote?: string;
  /** A gentle heads-up when the look or features asked for may not fit the budget. */
  budgetNote?: string;
  droppedQuotes: number;
  /** Phone numbers, emails and UPI IDs in the request: contact details, never a project decision. */
  contacts?: Contact[];
  /** Questions the client asked ("Can you also suggest colours?"): to answer in the reply. */
  clientAsks?: Receipt[];
  /** Social media posts (a content job with its own checklist), or design only (no build). */
  variant?: Variant;
}

export type Variant = "social" | "design" | "print";

export interface Contact {
  kind: "phone" | "email" | "upi";
  value: string;
  receipt: Receipt;
}
