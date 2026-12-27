import { PROJECT_TYPE_LABEL, variantOf } from "./checklists";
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
  /** Sentences that apply to every request in the message ("15k total", "before Navratri"), copied into each. */
  shared?: string[];
  /** Which of the budget and date came from those shared sentences. */
  sharedKeys?: ("budget" | "deadline")[];
}

interface Piece {
  sourceId: string;
  start: number;
  end: number;
  text: string;
  /** Names no job, but gives a budget or date that may be for all of them. */
  loose?: "budget" | "deadline" | "both";
}

interface Group {
  /** Who sent it (their name or business), when the file says. */
  sender?: string;
  type?: ProjectType;
  business?: string;
  deliverable?: string;
  budget?: string;
  deadline?: string;
  /** The file's whole budget, when it gives one: two files with different budgets are two clients. */
  fileBudget?: string;
  /** Started because a file came from another client: its sentences never join an earlier client's request. */
  client?: boolean;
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
    // "a website for the studio and also Instagram posts": two kinds of work in one sentence are
    // two pieces, cut at "and also", so the second can be its own request.
    const cut = /(?:,\s*|\s+)(?=(?:and also|as well as|and separately|plus|aur saath mein|aur)\s)/gi;
    let c: RegExpExecArray | null;
    while ((c = cut.exec(text))) {
      const head = typeOf(text.slice(0, c.index));
      const tail = typeOf(text.slice(c.index + c[0].length));
      if (head && tail && head.type !== tail.type) {
        const at = start + c.index + c[0].length;
        out.push({ sourceId: doc.id, start, end: at, text: t.slice(start, at) });
        out.push({ sourceId: doc.id, start: at, end, text: t.slice(at, end) });
        return;
      }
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
    // Pieces that weren't next to each other are kept apart ("…"), so no quote can run across the gap.
    else out += (out ? (last && last.sourceId === p.sourceId && !/[.!?]\s*$/.test(out) ? " … " : " ") : "") + text.slice(p.start, p.end).replace(/^\s+/, "");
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

/**
 * Words that are never a business's name or kind: pronouns and connectors in English and Hindi
 * ("humko", "aur", "mera"), and words about the work's age ("current", "old", "existing").
 */
export const NOT_A_NAME_WORD =
  /^(?:the|a|an|this|that|these|those|current|old|older|existing|previous|present|new|latest|own|same|other|another|whole|entire|i|we|us|me|my|our|you|your|it|its|he|she|they|them|his|her|their|hum|humko|hamko|humein|hamein|humne|main|mai|mujhe|mujhko|mera|meri|mere|mero|apna|apni|apne|hamara|hamari|hamare|humara|humari|humare|aap|aapka|aapki|aapke|tum|tumhara|aur|ya|par|lekin|magar|toh|to|bhi|ki|ka|ke|ko|se|me|mein|ek|yeh|ye|woh|wo|isko|usko|iska|uska|jo|kya|koi|kuch|sab|dono|liye)$/i;

/** Words after "for my" that name people or occasions, not a business: never a reason to split. */
const NOT_A_BUSINESS =
  /^(?:current|old|existing|previous|present|latest|both|all|each|them|these|those|before|total|page|pages|account|handle|profile|feed|channel|late|delay(?:ed)?|reply|response|trouble|confusion|inconvenience|wait(?:ing)?|now|today|tomorrow|example|instance|sure|real|free|sale|customers?|clients?|users?|people|family|friends?|kids|children|students|team|staff|members|visitors|audience|followers|business|company|brand|work|project|me|us|it|this|that|launch|event|sale|offer|marketing|ads|diwali|festival|website|site|app|logo|home|phone|mobile|desktop|professional|modern|simple|nice|good|beautiful|premium|basic|clean|new|proper)$/;

/** "for my gym" → "gym"; "bakery logo" → "bakery". */
function businessOf(text: string, noun?: string): string | undefined {
  const forMy = /\bfor (?:(?:my|our|a|an|the|his|her|their|apni|meri|mera)\s+)?(\p{L}[\p{L}'&-]*(?: \p{L}[\p{L}'&-]*)?)/iu.exec(text);
  if (forMy) {
    const w = forMy[1].toLowerCase().split(" ");
    const stop = /^(?:by|before|within|in|on|at|and|with|budget|asap|the|next|around|about|under|max|rs|inr|days?|weeks?|months?|which|that|where|please|pls|urgently|quickly|soon|jaldi|chahiye|needed|ready|also|too|is|was|will|should|can|i|we|so|due|ke|ki|ka|se|me|mein)$/;
    // "for JEE and NEET": an exam or acronym, never the business ("Website for the jee").
    const acronym = /^\p{Lu}{2,}$/u.test(forMy[1].split(" ")[0]);
    const first = w[0] && !acronym && w[0].length >= 3 && !stop.test(w[0]) && !NOT_A_BUSINESS.test(w[0]) && !NOT_A_NAME_WORD.test(w[0]) ? w[0] : undefined;
    // "for my bakery Sweet Crumbs": a capitalised word after a plain one is the business's name, not part of its kind.
    const named = /^\p{Lu}/u.test(forMy[1].split(" ")[1] ?? "") && !/^\p{Lu}/u.test(forMy[1]);
    const kept = first && w[1] && !named && !stop.test(w[1]) && !NOT_A_BUSINESS.test(w[1]) ? w.join(" ") : first;
    if (kept) return kept;
  }
  // "apni bakery ke liye": Hinglish for "for my bakery".
  // "apne cloud kitchen ke liye": up to two words name the kind of business.
  const apni = /\b(?:apni|apne|meri|mera|mere|hamari|hamara|humari|humara|hamare)\s+(\p{L}+(?:\s+\p{L}+)?)\s+(?:ke|ki|ka)\s+liye\b/iu.exec(text);
  // "apne photography business ke liye": the kind is "photography".
  const apniWords = (apni?.[1].toLowerCase().split(/\s+/) ?? []).filter((w, i, all) => !(i === all.length - 1 && all.length > 1 && /^(?:business|kaam|company|brand)$/.test(w)));
  if (apni && apniWords.every((w) => !NOT_A_BUSINESS.test(w) && !NOT_A_NAME_WORD.test(w))) return apniWords.join(" ");
  if (noun) {
    // Only where the sentence starts with it ("Bakery logo, 8000…"), not "feels like a booking app".
    const before = new RegExp(`^[\\s\\-–•*\\d.)]*(?:(?:also|and|plus|then|aur)\\s+)?(?:(?:a|an|my|our|ek)\\s+)?([a-z]+)\\s+${noun.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").exec(text);
    if (before && !NOT_A_BUSINESS.test(before[1].toLowerCase()) && !NOT_A_NAME_WORD.test(before[1]) && !/^(?:a|an|the|my|our|new|ek|simple|modern|nice|good|small|basic|one|need|needs|want|wants|its|premium|clean|mobile|android|ios|landing|web|full|whole|static|single|proper|online|ecommerce|custom|fresh|cool|professional|another|second|also|and|plus|or|also)$/i.test(before[1])) return before[1].toLowerCase();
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
  /^(?:I|I'm|Im|Hi|Hello|Hey|Dear|Thanks|Before|After|By|Till|Until|Total|Both|For|From|With|Looking|Calm|Soft|Need|Thank|Please|Also|And|But|So|We|Our|My|Me|The|A|An|This|That|It|Its|Need|Needs|Budget|Rs|INR|Website|Site|App|Logo|Brand|Instagram|Facebook|WhatsApp|Google|YouTube|Android|iOS|Play|Store|India|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Diwali|Navratri|Holi|Lohri|Eid|Christmas|Dussehra|Pongal|Onam|Ganesh|New|Year|ASAP|UI|UX|SEO|CA|Bhai|Sir|Madam|Ma'am|Regards|Best|Warm|Kind|Team|Subject|Re|Fwd|Hii|Namaste)$/;

/**
 * The business's own name, when the client writes it: "for Sattva Yoga", "for my bakery Sweet
 * Crumbs", "I'm Meera from Sattva Yoga", "called Bloom & Co". Used only to name a request.
 */
export function brandOf(text: string): string | undefined {
  // A name never runs across a line break: "law firm\n\nDear Team" is not the name "Team".
  const NAME = "(\\p{Lu}[\\p{L}'’&.-]*(?:[ \\t]+(?:&[ \\t]+)?\\p{Lu}[\\p{L}'’&.-]*){0,3})";
  const patterns = [
    // A file that opens with the business's name on its own line: "Excel Coaching Institute",
    // "Priya Lens Photography - website requirements".
    // Two words at least, and never a greeting ("Dear Ritu", "Hi Rohit").
    new RegExp(`^[ \\t]*(?!(?:Hi|Hello|Hey|Dear|Namaste|Subject|Re|Fwd|Thanks|Regards)\\b)(\\p{Lu}[\\p{L}'’&.-]*(?:[ \\t]+(?:&[ \\t]+)?\\p{Lu}[\\p{L}'’&.-]*){1,3})[ \\t]*(?:\\n|[-–:|]|$)`, "u"),
    // "a small florist shop Petal Story", "our studio Sattva Yoga"
    new RegExp(`\\b(?:shop|store|studio|salon|caf[eé]|bakery|boutique|clinic|firm|company|business|brand|restaurant|gym|academy|agency|tapri|dukaan|dukan|dhaba|parlour|parlor)\\s*,?\\s+(?:hai\\s+|is\\s+)?(?:called\\s+|named\\s+)?${NAME}`, "u"),
    new RegExp(`\\bfor\\s+(?:my|our|the)\\s+(?:[a-z]+\\s+){1,2}${NAME}`, "u"),
    new RegExp(`\\b(?:called|named)\\s+${NAME}`, "u"),
    // Hinglish: "mera Pranav Yoga Studio hai", "hamari company Zest Foods hai".
    new RegExp(`\\b(?:[Mm]era|[Mm]eri|[Mm]ere|[Hh]amara|[Hh]amari|[Hh]amare|[Hh]umara|[Hh]umari|[Aa]pna|[Aa]pni)\\s+(?:(?:company|business|brand|studio|shop|dukaan)\\s+)?${NAME}\\s+(?:hai|h|he)\\b`, "u"),
    // "Pranav Yoga Studio ke liye website chahiye": two capitalised words at least.
    new RegExp(`(?:^|[.!?\\n]\\s*|\\s)(\\p{Lu}[\\p{L}'’&.-]*(?:[ \\t]+(?:&[ \\t]+)?\\p{Lu}[\\p{L}'’&.-]*){1,3})\\s+(?:ke|ki|ka)\\s+(?:liye|liya|website|logo|app)\\b`, "u"),
    new RegExp(`\\b(?:from|at|for|behalf of)\\s+${NAME}`, "u"),
    new RegExp(`\\b(?:[Ww]e are|[Ww]e're)\\s+${NAME}`, "u"),
    new RegExp(`\\b(?:run|runs|own|owns|manage|manages)\\s+${NAME}`, "u"),
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    // Drop leading and trailing words that aren't part of a name ("Sattva Yoga Diwali" → "Sattva Yoga").
    const words = m[1].split(/\s+/);
    // A name ends where its sentence does: "Chai Adda. Ek simple…" is "Chai Adda".
    const end = words.findIndex((w) => /[.]$/.test(w) && !/^(?:[A-Z]\.)+$|^(?:Co|Pvt|Ltd|Inc|St)\.$/.test(w));
    if (end >= 0) words.splice(end + 1);
    const notName = (w: string) => NOT_A_NAME.test(w) || NOT_A_NAME_WORD.test(w);
    while (words.length && notName(words[0].replace(/[.'’]$/, ""))) words.shift();
    while (words.length && notName(words[words.length - 1].replace(/[.'’,]$/, ""))) words.pop();
    // "Humko Aur Website": a name is never only pronouns, connectors or job words.
    if (words.some((w) => notName(w.replace(/[.'’,]$/, "")))) continue;
    const name = words.join(" ").replace(/[.,’']+$/, "");
    if (name.length >= 3 && !/^\p{Lu}+$/u.test(name.replace(/\s/g, "")) ) return name;
  }
  return undefined;
}

/**
 * The name a logo should show, only when it is clearly the business's: "from Pune", "at Bandra"
 * or "logo for Pune" may be a place, so one word after "for" is not enough.
 */
export function nameForLogo(text: string): string | undefined {
  const name = brandOf(text);
  if (!name) return undefined;
  const before = text.slice(0, text.indexOf(name)).trimEnd();
  if (/\b(?:from|at|in|near|behalf of)$/i.test(before)) return undefined;
  return !/\s/.test(name) && /\bfor$/i.test(before) ? undefined : name;
}

/**
 * Who a file or message is from: "I'm Meera", "From: Neha", a sign-off name, or the business it
 * speaks for. Two files from different senders are two requests, whatever they ask for.
 */
export function senderOf(text: string): string | undefined {
  const from = /^\s*from\s*:\s*([^\n<]+)/im.exec(text);
  if (from) return from[1].trim().toLowerCase();
  // A WhatsApp export or screenshot: "[10/12/26, 4:05 pm] Rahul Shoots: …".
  const chat = /^\s*\[[^\]\n]{4,40}\]\s*([^:\n]{2,40}):/m.exec(text);
  if (chat) return chat[1].trim().toLowerCase();
  const said = /\b(?:I'm|I’m|I am|this is|my name is|mera naam)\s+(\p{Lu}[\p{Ll}]+)/u.exec(text);
  if (said && !NOT_A_NAME.test(said[1])) return said[1].toLowerCase();
  const sign = /(?:^|\n)\s*(?:regards|best regards|warm regards|kind regards|thanks|thank you|cheers|sincerely|dhanyavaad)[,.!]?\s*\n\s*(?:[-–]\s*)?(\p{Lu}[\p{Ll}]+)/iu.exec(text);
  if (sign && !NOT_A_NAME.test(sign[1])) return sign[1].toLowerCase();
  return brandOf(text)?.toLowerCase();
}

/** A short title for a request: the job and who it's for ("Website for Sattva Yoga"), else its first words. */
/**
 * A saved draft's title worked out again with today's rules: "Request for Chai Corner" becomes
 * "Menu card for Chai Corner". The old title stays when the new one would lose who it is for (a
 * part split from a longer message was named with the whole message's business).
 */
export function freshTitle(old: string, sources: SourceDoc[]): string {
  const now = titleOf(sources);
  const tail = (t: string) => / (?:for|from) .+$/.exec(t)?.[0].toLowerCase() ?? "";
  if (now === old) return old;
  if (/^Request\b/.test(old) && !/^Request\b/.test(now) && now !== "Untitled request") return now;
  return tail(old) && tail(now) === tail(old) ? now : old;
}

export function titleOf(sources: SourceDoc[]): string {
  const part = splitRequests(sources)[0];
  if (part && part.type !== "other") return part.label;
  const first = sources.find((s) => s.text.trim())?.text.trim().replace(/\s+/g, " ");
  if (!first) return "Untitled request";
  if (part && part.label !== "Request") return part.label;
  // No job named yet: who it is from, never the message's first words.
  const brand = brandOf(sources.map((s) => s.text).join("\n"));
  if (brand) return `Request from ${brand}`;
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

/**
 * One email from one client: it opens with a greeting and closes with a sign-off and a name.
 * However many things it mentions ("our current website", "a law firm"), it is one request
 * unless the client says another job is separate.
 */
function signedEmail(text: string): boolean {
  // "Subject: …", "To: …" lines above the greeting are the same email.
  return /^\s*(?:(?:subject|re|fwd?|to|cc|from|date)\s*:[^\n]*\n\s*)*(?:dear|respected|hi|hello|hey|greetings|good (?:morning|afternoon|evening))\b/i.test(text) &&
    /(?:^|\n)\s*(?:regards|best regards|warm regards|kind regards|thanks(?: and regards| & regards)?|thank you|sincerely|yours (?:sincerely|faithfully|truly)|cheers|dhanyavaad)[,.!]?\s*\n\s*\S/i.test(text);
}

const SEPARATE = /\b(?:separately|separate(?:ly)? (?:project|job|thing|work|request)|another (?:project|job|thing)|different (?:project|job)|unrelated|alag se)\b/i;

/** Splits the sources into separate requests. One request (the usual case) returns one part. */
export function splitRequests(sources: SourceDoc[], ref: Date = new Date()): RequestPart[] {
  const groups: Group[] = [];
  for (const doc of sources) {
    let startedHere = false;
    const sender = sources.length > 1 ? (doc.chatFrom?.toLowerCase() ?? senderOf(doc.text)) : undefined;
    // Each file's own budget: a coaching institute's PDF (₹60,000) and a photographer's screenshot
    // (₹25,000) are two clients, even when neither names who sent it.
    const fileBudget = sources.length > 1 ? budgetOf(doc.text) : undefined;
    // A signed email is one client's one request, unless the client says a job is separate.
    const oneEmail = signedEmail(doc.text) && !SEPARATE.test(doc.text);
    for (const p of sentences(doc)) {
      const t = typeOf(p.text);
      // "my sister runs a small bakery and needs a logo": a business someone runs, beside a job.
      const business = businessOf(p.text, t?.noun) ?? (t ? runsBusiness(p.text) : undefined);
      const budget = budgetOf(p.text);
      const deadline = deadlineOf(p.text, ref);
      const g = groups[groups.length - 1];
      if (!t && !business && (budget || deadline)) p.loose = budget && deadline ? "both" : budget ? "budget" : "deadline";
      // A sentence opens a new request when it names another job: work for another business,
      // or another kind of work with its own budget or date beside one that already has them.
      // A second budget alone is a conflict inside one request, not a new request.
      const otherBusiness = !!(business && g?.business && business !== g.business);
      const otherKind = !!(t && g?.type && t.type !== g.type);
      // "Also, separately, … a logo": the client says it is another job.
      // "Also 3 Instagram posts a week": another kind of job, added on. Not "also the text for the site".
      // Hinglish and plain English say it after the job: "Instagram reels bhi chahiye", "reels too".
      const addedOn = otherKind && (/^\s*(?:also|and also|plus|aur|saath (?:hi|mein)|along with that)\b/i.test(p.text) || /\b(?:bhi|bhee)\b|\b(?:too|as well)\s*[.!]?\s*$/i.test(p.text)) && !/\b(?:site|website|app|logo)\b/i.test(p.text.replace(t!.noun, ""));
      const apart = otherKind && (SEPARATE.test(p.text) || addedOn);
      const differs =
        !!g && !!t && !(oneEmail && startedHere) && (otherBusiness || apart || (otherKind && !!(budget || deadline) && !!(g.budget || g.deadline)));
      // A new file starts a new request when it names a job of its own, or comes from someone else
      // (Meera's yoga studio PDF and Neha's florist screenshot are two clients, never one brief).
      const otherSender = !!g && !startedHere && ((!!sender && !!g.sender && sender !== g.sender) || (!!fileBudget && !!g.fileBudget && fileBudget !== g.fileBudget));
      const newFile = !!g && !startedHere && (otherSender || (!!t && (otherBusiness || (otherKind && !!(budget || deadline || business)))));
      // "Website pe couples combo…" after the Instagram line: a detail for the job of that kind the
      // same client already asked for, not a new request and not the latest one's.
      const earlier = !!t && !newFile && !g?.client && !(oneEmail && startedHere) && !otherBusiness && !apart && g?.type !== t.type ? groups.find((o) => o !== g && o.type === t.type && (!o.sender || !sender || o.sender === sender)) : undefined;
      if (earlier && !SEPARATE.test(p.text)) {
        earlier.pieces.push(p);
        earlier.budget ??= budget;
        earlier.deadline ??= deadline;
      } else if (!g || differs || newFile) {
        groups.push({ sender, type: t?.type, business, deliverable: t?.noun, budget, deadline, fileBudget, ...(otherSender ? { client: true } : {}), pieces: [p] });
      } else {
        g.pieces.push(p);
        g.sender ??= sender;
        g.fileBudget ??= fileBudget;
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
    if (prev && !g.type && !g.business && !g.client && !(g.sender && prev.sender && g.sender !== prev.sender)) prev.pieces.push(...g.pieces);
    else real.push(g);
  }
  if (real.length > 1 && !real[0].type && !real[0].business && !(real[0].sender && real[1].sender && real[0].sender !== real[1].sender)) {
    real[1].pieces.unshift(...real[0].pieces);
    real.shift();
  }

  // Details for the whole message ("15k total", "before Diwali, actually Navratri") belong to every
  // request: one that says so ("total", "both", "everything"), or one that only some requests
  // could own because the others have no budget or date of their own.
  const TOTAL = /\b(?:total|overall|in all|altogether|combined|both|everything|all of (?:it|this|them)|for all|sab|dono|milake)\b/i;
  const shared: Piece[] = [];
  // Different clients' files share nothing: one client's timeline is never another's.
  if (real.length > 1 && !real.some((g) => g.client)) {
    for (const g of real)
      for (const p of g.pieces) {
        if (!p.loose) continue;
        const kinds = p.loose === "both" ? (["budget", "deadline"] as const) : [p.loose];
        const othersLack = kinds.every((k) => real.filter((o) => o !== g).every((o) => !(k === "budget" ? o.budget : o.deadline)));
        if (TOTAL.test(p.text) || othersLack) shared.push(p);
      }
    // "…aur Instagram reels chahiye, calm look, budget 30000 total, 3 hafte mein": a budget or date
    // said once inside one part's sentence covers every part when it says "total", or when no
    // other part has one of its own. Only that clause is shared, never the rest of the sentence.
    for (const g of real)
      for (const p of g.pieces) {
        if (p.loose || shared.includes(p)) continue;
        const re = /[^,;]+/g;
        for (let m = re.exec(p.text); m; m = re.exec(p.text)) {
          const clause = m[0];
          const kinds = [...(budgetOf(clause) ? (["budget"] as const) : []), ...(deadlineOf(clause, ref) ? (["deadline"] as const) : [])];
          if (!kinds.length) continue;
          const othersLack = kinds.every((k) => real.filter((o) => o !== g).every((o) => !o.pieces.some((q) => q !== p && (k === "budget" ? budgetOf(q.text) : deadlineOf(q.text, ref)))));
          if (!TOTAL.test(clause) && !(othersLack && TOTAL.test(p.text))) continue;
          const lead = clause.length - clause.trimStart().length;
          const start = p.start + m.index + lead;
          const text = clause.trim().replace(/[.!]+$/, "");
          shared.push({ sourceId: p.sourceId, start, end: start + text.length, text } as Piece);
        }
      }
    for (const g of real) {
      for (const p of shared) if (!g.pieces.some((q) => q === p || (q.sourceId === p.sourceId && q.start <= p.start && q.end >= p.end))) g.pieces.push(p);
      g.pieces.sort((a, b) => (a.sourceId === b.sourceId ? a.start - b.start : sources.findIndex((d) => d.id === a.sourceId) - sources.findIndex((d) => d.id === b.sourceId)));
      g.budget ??= shared.map((p) => budgetOf(p.text)).find(Boolean);
      g.deadline ??= shared.map((p) => deadlineOf(p.text, ref)).find(Boolean);
    }
  }

  // One client's look ("look calm aur natural hona chahiye") fits every part of the message: a part
  // that says nothing about its look gets that note too.
  const LOOK = /[^,.;!?\n]*\b(?:look|feel|vibe|theme|aesthetic)\b[^,.;!?\n]*/i;
  // A part with a look of its own ("earthy colours", "bright look") keeps only its own.
  const OWN_LOOK = /\b(?:look|feel|vibe|theme|aesthetic|colou?rs?|rang|style|palette|tones?|earthy|pastel|minimal(?:ist)?|dark|bright|vibrant|calm|modern|premium|elegant|playful)\b/i;
  if (real.length > 1 && !real.some((g) => g.client) && new Set(real.map((x) => x.sender).filter(Boolean)).size <= 1) {
    const notes = real.map((g) =>
      g.pieces.flatMap((p) => {
        const m = LOOK.exec(p.text);
        if (!m || !m[0].trim()) return [];
        const lead = m[0].length - m[0].trimStart().length;
        const start = p.start + m.index + lead;
        return [{ sourceId: p.sourceId, start, end: start + m[0].trim().length, text: m[0].trim() } as Piece];
      }),
    );
    real.forEach((g, k) => {
      if (notes[k].length || g.pieces.some((p) => OWN_LOOK.test(p.text) && !shared.includes(p))) return;
      for (const n of notes.flat()) if (!g.pieces.some((p) => p.sourceId === n.sourceId && p.start <= n.start && p.end >= n.end)) g.pieces.push(n);
      g.pieces.sort((a, b) => (a.sourceId === b.sourceId ? a.start - b.start : sources.findIndex((d) => d.id === a.sourceId) - sources.findIndex((d) => d.id === b.sourceId)));
    });
  }

  return real.map((g, k) => {
    const parts = sources
      .map((doc) => {
        const mine = g.pieces.filter((p) => p.sourceId === doc.id);
        if (!mine.length) return null;
        const all = sentences(doc);
        // Whole only when every sentence is in this part, not when the counts merely match.
        if (real.length === 1 || all.every((x) => mine.some((p) => p.start <= x.start && p.end >= x.end))) return doc;
        const text = joinPieces(mine, [doc]);
        // A cut-down copy: page numbers and timings no longer line up, so they are dropped.
        return { ...doc, id: `${doc.id}~${k + 1}`, name: doc.name, text, pages: undefined } as SourceDoc;
      })
      .filter((d): d is SourceDoc => !!d);
    const kind = g.type ? PROJECT_TYPE_LABEL[g.type] : "Request";
    const excerpt = joinPieces(g.pieces, sources);
    const social = /\b(instagram|facebook|linkedin)\b/i.exec(excerpt)?.[1] ?? (/\bsocial media\b/i.test(excerpt) ? "social media" : undefined);
    const made =
      g.type === "content" && !social && /\breels?\b/i.test(excerpt) && !/\b(?:posts?|blogs?|articles?|copy)\b/i.test(excerpt)
        ? "Reels"
        : g.type === "content" && social
        ? `${social.charAt(0).toUpperCase() + social.slice(1)} ${/\breels?\b/i.test(excerpt) && !/\bposts?\b/i.test(excerpt) ? "reels" : /\bstories\b/i.test(excerpt) && !/\bposts?\b/i.test(excerpt) ? "stories" : "posts"}`
        : g.deliverable && g.type === "branding" && /\blogo\b/i.test(excerpt) && /\b(menu card|visiting card|business card|brochure|flyer|poster|banner|packaging|labels?|stationery)\b/i.test(excerpt) && !/\b(?:menu card|visiting card|business card|brochure|flyer|poster|banner|packaging|labels?|stationery)\b/i.test(g.deliverable)
          ? `Logo and ${/\b(menu card|visiting card|business card|brochure|flyer|poster|banner|packaging|labels?|stationery)\b/i.exec(excerpt)![1].toLowerCase()}`
          : g.deliverable && g.type !== "content"
          ? g.deliverable.charAt(0).toUpperCase() + g.deliverable.slice(1)
          : kind;
    // Design only ("UI/UX design only, 10 screens, Figma"): "App design for Tiffin Express", not "App for…".
    const noun = g.type && variantOf(g.type, excerpt) === "design" && !/\bdesign\b/i.test(made) ? `${made.replace(/^Mobile app$/, "App")} design` : made;
    // One client's message: a part that names no business is for the one the other parts name.
    const oneClient = new Set(real.map((x) => x.sender).filter(Boolean)).size <= 1 && !real.some((x) => x.client);
    const own = g.business ?? runsBusiness(excerpt);
    const business = own ?? (oneClient ? real.map((x) => x.business).find(Boolean) : undefined);
    // One client's message: a part that doesn't name the business shares the one the message names.
    // "reels for the studio" in a message from Pranav Yoga Studio: the studio is that name.
    const whole = oneClient ? brandOf(sources.map((d) => d.text).join("\n")) : undefined;
    const brand = brandOf(excerpt) ?? (whole && (!own || new RegExp(`\\b${own.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(whole)) ? whole : undefined);
    // A chat with no business name is named for who sent it: "Logo for Rahul Shoots".
    const who = /^\s*\[[^\]\n]{4,40}\]\s*(\p{Lu}[\p{L}.'-]*(?: \p{Lu}[\p{L}.'-]*){0,2}):/mu.exec(excerpt)?.[1] ?? parts.map((d) => d.chatFrom).find((n) => !!n && /^\p{Lu}/u.test(n));
    const label = brand ? `${noun} for ${brand}` : who && !oneClient ? `${noun} for ${who}` : business ? `${noun} for the ${business}` : noun;
    return {
      id: `r${k + 1}`,
      label,
      type: g.type ?? "other",
      budget: g.budget,
      deadline: g.deadline ? fmtDate(g.deadline) : undefined,
      sources: parts,
      excerpt: excerpt.length > 160 ? `${excerpt.slice(0, 157)}…` : excerpt,
      ...(shared.length
        ? {
            shared: shared.map((p) => p.text.trim()),
            sharedKeys: [
              ...(g.budget && shared.some((p) => budgetOf(p.text) === g.budget) ? (["budget"] as const) : []),
              ...(g.deadline && shared.some((p) => deadlineOf(p.text, ref) === g.deadline) ? (["deadline"] as const) : []),
            ],
          }
        : {}),
    };
  });
}
