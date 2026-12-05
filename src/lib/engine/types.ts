export type SourceKind = "text" | "pdf" | "image" | "docx" | "txt";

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
