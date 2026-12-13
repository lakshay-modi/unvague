import { PROJECT_TYPE_LABEL } from "./checklists";
import { BUDGET_PATTERN, isBusinessNoun, TYPE_TERMS } from "./lexicon";
import type { ProjectType, SourceDoc } from "./types";
import { formatBudget, resolveDeadline } from "./values";

/**
 * One message, or a set of files, can hold more than one job: "a gym website for ₹25,000 by
 * 15 Jan" and "a bakery logo for 8000 by 20 Dec". Read together they become one brief that
 * quietly keeps one budget and one date. This finds where one request ends and the next
 * begins, so the app can ask which one to review.
 */

export interface RequestPart {
  id: string;
  /** "Website for the gym", "Logo for the bakery". */
  label: string;
  type: ProjectType;
  budget?: string;
  deadline?: string;
  /** The sources cut down to this request's sentences (whole sources where they belong entirely). */
  sources: SourceDoc[];
  excerpt: string;
}

interface Piece {
  sourceId: string;
  start: number;
  end: number;
  text: string;
}

interface Group {
  /** Who sent it (their name or business), when the file says. */
  sender?: string;
  type?: ProjectType;
  business?: string;
  deliverable?: string;
  budget?: string;
  deadline?: string;
  pieces: Piece[];
}

/**
 * Sentences with their place in the source. A sentence ends at . ! ? or । only when a space,
 * a line break or the end follows, so "ravi@gymfit.in", "Rs.25,000" and "2.5 lakh" stay whole;
 * "Rs. 25,000" and "No. 5" don't end a sentence either.
 */
function sentences(doc: SourceDoc): Piece[] {
  const out: Piece[] = [];
  const t = doc.text;
  const push = (start: number, end: number) => {
    const text = t.slice(start, end);
    if (!text.trim()) return;
    const prev = out[out.length - 1];
    if (prev && prev.end === start && /\b(?:rs|no|approx|etc|mr|mrs|dr|st|e\.g|i\.e)\.$/i.test(prev.text.trim())) {
      prev.end = end;
      prev.text = t.slice(prev.start, end);
      return;
    }
    out.push({ sourceId: doc.id, start, end, text });
  };
  const stop = /[.!?।]+(?=\s|$)|\n+/g;
  let from = 0;
  let m: RegExpExecArray | null;
  while ((m = stop.exec(t))) {
    const end = m.index + m[0].length;
    push(from, end);
    from = end;
  }
  if (from < t.length) push(from, t.length);
  return out;
}

/** The pieces' own characters from the source: neighbours are kept exactly as written, gaps become a space. */
function joinPieces(pieces: Piece[], sources: SourceDoc[]): string {
  let out = "";
  let last: Piece | null = null;
  for (const p of pieces) {
    const text = sources.find((d) => d.id === p.sourceId)?.text ?? p.text;
    if (last && last.sourceId === p.sourceId && last.end === p.start) out += text.slice(p.start, p.end);
    else out += (out ? " " : "") + text.slice(p.start, p.end).replace(/^\s+/, "");
    last = p;
  }
  return out.trim();
}

const TYPE_ORDER = TYPE_TERMS.map((t) => t.type);

function typeOf(text: string): { type: ProjectType; noun: string } | undefined {
  let best: { type: ProjectType; noun: string; at: number } | undefined;
  for (const { type, pattern } of TYPE_TERMS) {
    const m = new RegExp(pattern.source, pattern.flags.replace("g", "")).exec(text);
    if (m && (!best || m.index < best.at || (m.index === best.at && TYPE_ORDER.indexOf(type) < TYPE_ORDER.indexOf(best.type)))) {
      best = { type, noun: m[0].toLowerCase(), at: m.index };
    }
  }
  return best && { type: best.type, noun: best.noun };
}

/** Words after "for my" that name people or occasions, not a business: never a reason to split. */
const NOT_A_BUSINESS =
  /^(?:late|delay(?:ed)?|reply|response|trouble|confusion|inconvenience|wait(?:ing)?|now|today|tomorrow|example|instance|sure|real|free|sale|customers?|clients?|users?|people|family|friends?|kids|children|students|team|staff|members|visitors|audience|followers|business|company|brand|work|project|me|us|it|this|that|launch|event|sale|offer|marketing|ads|diwali|festival|website|site|app|logo|home|phone|mobile|desktop)$/;

/** "for my gym" → "gym"; "bakery logo" → "bakery". */
function businessOf(text: string, noun?: string): string | undefined {
  const forMy = /\bfor (?:my|our|a|an|the|his|her|their|apni|meri|mera)?\s*(\p{L}[\p{L}'&-]*(?: \p{L}[\p{L}'&-]*)?)/iu.exec(text);
  if (forMy) {
    const w = forMy[1].toLowerCase().split(" ");
    const stop = /^(?:by|before|within|in|on|at|and|with|budget|asap|the|next|around|about|under|max|rs|inr|days?|weeks?|months?|which|that|where|please|pls|urgently|quickly|soon|jaldi|chahiye|needed|ready|also|too|is|was|will|should|can|i|we|so|due|ke|ki|ka|se|me|mein)$/;
    const first = w[0] && !stop.test(w[0]) && !NOT_A_BUSINESS.test(w[0]) ? w[0] : undefined;
    // "for my bakery Sweet Crumbs": a capitalised word after a plain one is the business's name, not part of its kind.
    const named = /^\p{Lu}/u.test(forMy[1].split(" ")[1] ?? "") && !/^\p{Lu}/u.test(forMy[1]);
    const kept = first && w[1] && !named && !stop.test(w[1]) && !NOT_A_BUSINESS.test(w[1]) ? w.join(" ") : first;
    if (kept) return kept;
  }
  // "apni bakery ke liye": Hinglish for "for my bakery".
  const apni = /\b(?:apni|apne|meri|mera|mere|hamari|hamara|humari|humara|hamare)\s+(\p{L}+)\s+(?:ke|ki|ka)\s+liye\b/iu.exec(text);
  if (apni && !NOT_A_BUSINESS.test(apni[1].toLowerCase())) return apni[1].toLowerCase();
  if (noun) {
    // Only where the sentence starts with it ("Bakery logo, 8000…"), not "feels like a booking app".
    const before = new RegExp(`^[\\s\\-–•*\\d.)]*(?:(?:also|and|plus|then|aur)\\s+)?(?:(?:a|an|my|our|ek)\\s+)?([a-z]+)\\s+${noun.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").exec(text);
    if (before && !NOT_A_BUSINESS.test(before[1].toLowerCase()) && !/^(?:a|an|the|my|our|new|ek|simple|modern|nice|good|small|basic|one|need|needs|want|wants|its|premium|clean|mobile|android|ios|landing|web|full|whole|static|single|proper|online|ecommerce|custom|fresh|cool|professional|another|second|also|and|plus|or|also)$/i.test(before[1])) return before[1].toLowerCase();
  }
  return undefined;
}

/**
 * For a request's name only, never for splitting: the business someone runs ("my sister runs a
 * small bakery and needs a logo" → "bakery"), so the card and the draft read "Logo for the bakery".
 */
function runsBusiness(text: string): string | undefined {
  const m = /\b(?:runs?|owns?|has|have|started|opened|running)\s+(?:a|an|my|our|her|his|their)?\s*(?:(?:small|new|little|local|tiny|family|home)\s+)?(\p{L}[\p{L}-]*)/iu.exec(text);
  return m && isBusinessNoun(m[1]) && !/^(?:business|company|brand|team|startup)$/i.test(m[1]) ? m[1].toLowerCase() : undefined;
}

/** Capitalised words that are not a business's own name. */
const NOT_A_NAME =
  /^(?:I|I'm|Im|Hi|Hello|Hey|Dear|Thanks|Thank|Please|Also|And|But|So|We|Our|My|Me|The|A|An|This|That|It|Its|Need|Needs|Budget|Rs|INR|Website|Site|App|Logo|Brand|Instagram|Facebook|WhatsApp|Google|YouTube|Android|iOS|Play|Store|India|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Diwali|Navratri|Holi|Lohri|Eid|Christmas|Dussehra|Pongal|Onam|Ganesh|New|Year|ASAP|UI|UX|SEO|CA|Bhai|Sir|Madam|Ma'am|Regards|Best|Warm|Kind)$/;

/**
 * The business's own name, when the client writes it: "for Sattva Yoga", "for my bakery Sweet
 * Crumbs", "I'm Meera from Sattva Yoga", "called Bloom & Co". Used only to name a request.
 */
export function brandOf(text: string): string | undefined {
  const NAME = "(\\p{Lu}[\\p{L}'’&.-]*(?:\\s+(?:&\\s+)?\\p{Lu}[\\p{L}'’&.-]*){0,3})";
  const patterns = [
    // "a small florist shop Petal Story", "our studio Sattva Yoga"
    new RegExp(`\\b(?:shop|store|studio|salon|caf[eé]|bakery|boutique|clinic|firm|company|business|brand|restaurant|gym|academy|agency)\\s+(?:called\\s+|named\\s+)?${NAME}`, "u"),
    new RegExp(`\\bfor\\s+(?:my|our|the)\\s+(?:[a-z]+\\s+){1,2}${NAME}`, "u"),
    new RegExp(`\\b(?:called|named)\\s+${NAME}`, "u"),
    new RegExp(`\\b(?:from|at|for)\\s+${NAME}`, "u"),
    new RegExp(`\\b(?:[Ww]e are|[Ww]e're)\\s+${NAME}`, "u"),
    new RegExp(`\\b(?:run|runs|own|owns|manage|manages)\\s+${NAME}`, "u"),
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    // Drop leading and trailing words that aren't part of a name ("Sattva Yoga Diwali" → "Sattva Yoga").
    const words = m[1].split(/\s+/);
    while (words.length && NOT_A_NAME.test(words[0].replace(/[.'’]$/, ""))) words.shift();
    while (words.length && NOT_A_NAME.test(words[words.length - 1].replace(/[.'’,]$/, ""))) words.pop();
    const name = words.join(" ").replace(/[.,’']+$/, "");
    if (name.length >= 3 && !/^\p{Lu}+$/u.test(name.replace(/\s/g, "")) ) return name;
  }
  return undefined;
}

/**
 * Who a file or message is from: "I'm Meera", "From: Neha", a sign-off name, or the business it
 * speaks for. Two files from different senders are two requests, whatever they ask for.
 */
export function senderOf(text: string): string | undefined {
  const from = /^\s*from\s*:\s*([^\n<]+)/im.exec(text);
  if (from) return from[1].trim().toLowerCase();
  const said = /\b(?:I'm|I’m|I am|this is|my name is|mera naam)\s+(\p{Lu}[\p{Ll}]+)/u.exec(text);
  if (said && !NOT_A_NAME.test(said[1])) return said[1].toLowerCase();
  const sign = /(?:^|\n)\s*(?:regards|best regards|warm regards|kind regards|thanks|thank you|cheers|sincerely|dhanyavaad)[,.!]?\s*\n\s*(?:[-–]\s*)?(\p{Lu}[\p{Ll}]+)/iu.exec(text);
  if (sign && !NOT_A_NAME.test(sign[1])) return sign[1].toLowerCase();
  return brandOf(text)?.toLowerCase();
}

/** A short title for a request: the job and who it's for ("Website for Sattva Yoga"), else its first words. */
export function titleOf(sources: SourceDoc[]): string {
  const part = splitRequests(sources)[0];
  if (part && part.type !== "other") return part.label;
  const first = sources.find((s) => s.text.trim())?.text.trim().replace(/\s+/g, " ");
  if (!first) return "Untitled request";
  if (part && part.label !== "Request") return part.label;
  if (first.length <= 48) return first;
  const cut = first.slice(0, 48);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : 48)}…`;
}

function budgetOf(text: string): string | undefined {
  const m = new RegExp(BUDGET_PATTERN.source, BUDGET_PATTERN.flags.replace("g", "")).exec(text);
  // "budget about Rs.25,000": the words just before the amount say it is approximate.
  if (m) return formatBudget(`${/\b(?:about|around|approx\w*|roughly|lagbhag|max(?:imum)?|up\s?to|upto|under|within)\s*$/i.exec(text.slice(Math.max(0, m.index - 16), m.index))?.[0] ?? ""}${m[0]}`) || undefined;
  // "Bakery logo - 8000 - due 20 Dec": a bare amount beside a job, not a year, count or date.
  const bare = /(?<![\d.,/-])(\d{1,3}(?:,\d{2,3})+|\d{4,7})(?![\d,/-]|\s*(?:pages?|screens?|sq|ft|followers|users|people|km|am|pm|st|nd|rd|th)\b)/i.exec(text);
  if (!bare || !typeOf(text)) return undefined;
  const n = Number(bare[1].replace(/,/g, ""));
  return n >= 500 && !(n >= 1900 && n <= 2100) ? formatBudget(bare[1]) || undefined : undefined;
}

function deadlineOf(text: string, ref: Date): string | undefined {
  if (!/\b(?:by|due|before|deadline|till|until|within|in|tak|pehle|se pehle|chahiye|need(?:ed)?|live|ready|deliver)\b|\d+\s*(?:din|days?|weeks?|hafte)/i.test(text)) return undefined;
  const d = resolveDeadline(text, ref);
  return d ? d.date.toDateString() : undefined;
}

const fmtDate = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const SEPARATE = /\b(?:separately|separate(?:ly)? (?:project|job|thing|work|request)|another (?:project|job|thing)|different (?:project|job)|unrelated|alag se)\b/i;

/** Splits the sources into separate requests. One request (the usual case) returns one part. */
export function splitRequests(sources: SourceDoc[], ref: Date = new Date()): RequestPart[] {
  const groups: Group[] = [];
  for (const doc of sources) {
    let startedHere = false;
    const sender = sources.length > 1 ? senderOf(doc.text) : undefined;
    for (const p of sentences(doc)) {
      const t = typeOf(p.text);
      // "my sister runs a small bakery and needs a logo": a business someone runs, beside a job.
      const business = businessOf(p.text, t?.noun) ?? (t ? runsBusiness(p.text) : undefined);
      const budget = budgetOf(p.text);
      const deadline = deadlineOf(p.text, ref);
      const g = groups[groups.length - 1];
      // A sentence opens a new request when it names another job: work for another business,
      // or another kind of work with its own budget or date beside one that already has them.
      // A second budget alone is a conflict inside one request, not a new request.
      const otherBusiness = !!(business && g?.business && business !== g.business);
      const otherKind = !!(t && g?.type && t.type !== g.type);
      // "Also, separately, … a logo": the client says it is another job.
      const apart = otherKind && SEPARATE.test(p.text);
      const differs =
        !!g && !!t && (otherBusiness || apart || (otherKind && !!(budget || deadline) && !!(g.budget || g.deadline)));
      // A new file starts a new request when it names a job of its own, or comes from someone else
      // (Meera's yoga studio PDF and Neha's florist screenshot are two clients, never one brief).
      const otherSender = !!g && !startedHere && !!sender && !!g.sender && sender !== g.sender;
      const newFile = !!g && !startedHere && (otherSender || (!!t && (otherBusiness || (otherKind && !!(budget || deadline || business)))));
      if (!g || differs || newFile) {
        groups.push({ sender, type: t?.type, business, deliverable: t?.noun, budget, deadline, pieces: [p] });
      } else {
        g.pieces.push(p);
        g.sender ??= sender;
        g.type ??= t?.type;
        g.business ??= business;
        g.deliverable ??= t?.noun;
        g.budget ??= budget;
        g.deadline ??= deadline;
      }
      startedHere = true;
    }
  }
  // Groups that name no job of their own ("Thanks!") belong to the one before them.
  const real: Group[] = [];
  for (const g of groups) {
    const prev = real[real.length - 1];
    if (prev && !g.type && !g.business && !(g.sender && prev.sender && g.sender !== prev.sender)) prev.pieces.push(...g.pieces);
    else real.push(g);
  }
  if (real.length > 1 && !real[0].type && !real[0].business && !(real[0].sender && real[1].sender && real[0].sender !== real[1].sender)) {
    real[1].pieces.unshift(...real[0].pieces);
    real.shift();
  }

  return real.map((g, k) => {
    const parts = sources
      .map((doc) => {
        const mine = g.pieces.filter((p) => p.sourceId === doc.id);
        if (!mine.length) return null;
        const all = sentences(doc);
        if (real.length === 1 || mine.length === all.length) return doc;
        const text = joinPieces(mine, [doc]);
        // A cut-down copy: page numbers and timings no longer line up, so they are dropped.
        return { ...doc, id: `${doc.id}~${k + 1}`, name: doc.name, text, pages: undefined } as SourceDoc;
      })
      .filter((d): d is SourceDoc => !!d);
    const kind = g.type ? PROJECT_TYPE_LABEL[g.type] : "Request";
    const noun = g.deliverable && g.type !== "content" ? g.deliverable.charAt(0).toUpperCase() + g.deliverable.slice(1) : kind;
    const excerpt = joinPieces(g.pieces, sources);
    const business = g.business ?? runsBusiness(excerpt);
    const brand = brandOf(excerpt);
    const label = brand ? `${noun} for ${brand}` : business ? `${noun} for the ${business}` : noun;
    return {
      id: `r${k + 1}`,
      label,
      type: g.type ?? "other",
      budget: g.budget,
      deadline: g.deadline ? fmtDate(g.deadline) : undefined,
      sources: parts,
      excerpt: excerpt.length > 160 ? `${excerpt.slice(0, 157)}…` : excerpt,
    };
  });
}
