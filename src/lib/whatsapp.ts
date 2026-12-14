/**
 * Cleans a pasted or exported WhatsApp chat: drops timestamps, sender names and system lines
 * ("Messages and calls are end-to-end encrypted", "<Media omitted>"), keeps the messages.
 * Handles Android ("12/05/26, 10:42 am - Ravi: hi") and iPhone ("[12/05/26, 10:42:13 AM] Ravi: hi") exports.
 */
// The year is optional: a copied message reads "[12/12, 9:41 PM] Ananya: …".
const STAMP = String.raw`\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?,?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:[\s\u202f]?[ap]\.?\s?m\.?)?`;
const ANDROID = new RegExp(`^${STAMP}\\s+-\\s+(.*)$`, "i");
const IOS = new RegExp(`^\\[${STAMP}\\]\\s+(.*)$`, "i");
const SENDER = /^([^:]{1,40}):\s([\s\S]*)$/;
const NOISE = /^(?:<media omitted>|image omitted|video omitted|audio omitted|sticker omitted|document omitted|gif omitted|this message was deleted|you deleted this message|<this message was edited>|null)$/i;

export interface CleanedChat {
  text: string;
  messages: number;
}

/** Asking for work: "need a logo", "chahiye", "can you make…". */
const ASKS = /\b(?:need|needs|want|wants|looking for|require|chahiye|chahie|banwana|banwani|banana|bana do|can you (?:make|design|build|do)|could you (?:make|design|build|do)|please (?:make|design|build))\b/i;

/** The client in a chat: the first sender who asks for work, else the first sender. */
export function clientIn(messages: { who: string; body: string }[]): string | undefined {
  const people = messages.filter((m) => !/^(?:you|me)$/i.test(m.who));
  if (new Set(people.map((m) => m.who)).size < 2) return undefined;
  return (people.find((m) => ASKS.test(m.body)) ?? people[0])?.who;
}

/** Returns null when the text doesn't look like a WhatsApp chat. */
export function cleanWhatsApp(raw: string): CleanedChat | null {
  const lines = raw.replace(/[‎‏]/g, "").split(/\r?\n/);
  const nonEmpty = lines.filter((l) => l.trim());
  const stamped = nonEmpty.filter((l) => ANDROID.test(l.trim()) || IOS.test(l.trim()));
  if (stamped.length < 2 || stamped.length < nonEmpty.length * 0.5) return null;

  // Only the client's messages: the sender who asked for the work. The freelancer's replies
  // ("Lakshay: Sure, what style?") are never read as the client's words.
  const client = clientIn(lines.map((l) => l.trim().match(ANDROID) ?? l.trim().match(IOS)).flatMap((m) => {
    const s = m?.[1].match(SENDER);
    return s ? [{ who: s[1].trim(), body: s[2] }] : [];
  }));
  const out: string[] = [];
  let theirs = true;
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    const m = t.match(ANDROID) ?? t.match(IOS);
    if (m) {
      const s = m[1].match(SENDER);
      if (!s) continue; // system line: no sender
      theirs = !client || s[1].trim() === client;
      if (!theirs) continue;
      const body = s[2].trim();
      if (!body || NOISE.test(body)) continue;
      out.push(body);
    } else if (theirs && out.length && !NOISE.test(t)) {
      out[out.length - 1] += `\n${t}`; // continuation of a multi-line message
    }
  }
  return out.length ? { text: out.join("\n"), messages: out.length } : null;
}

const LINE_STAMP = new RegExp(`^\\s*(?:\\[${STAMP}\\]|${STAMP}\\s+-)\\s*`, "i");

/**
 * Before a request is read: WhatsApp timestamps and sender names come off every line that starts
 * with one, even a single copied message, so "[12/12, 9:41 PM]" never becomes a deadline and
 * "Ananya:" never becomes part of the request. Text without them is returned as it is.
 */
export function stripChatStamps(raw: string): string {
  const chat = cleanWhatsApp(raw);
  if (chat) return chat.text;
  if (!raw.split(/\r?\n/).some((l) => LINE_STAMP.test(l))) return raw;
  return raw
    .split(/\r?\n/)
    .map((l) => {
      const m = LINE_STAMP.exec(l);
      if (!m) return l;
      const rest = l.slice(m[0].length);
      const s = rest.match(SENDER);
      return (s ? s[2] : rest).trim();
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Who the client is in a chat: the sender of most of its messages ("Simran"), first name only.
 * "You", phone numbers and the user's own side are not the client. Undefined when there is no chat.
 */
export function chatSender(raw: string): string | undefined {
  const count = new Map<string, number>();
  for (const line of raw.replace(/[‎‏]/g, "").split(/\r?\n/)) {
    const m = LINE_STAMP.exec(line);
    if (!m) continue;
    const s = line.slice(m[0].length).match(SENDER);
    const who = s?.[1].trim();
    if (!who || /^(?:you|me|aap)$/i.test(who) || /^[+\d\s()-]+$/.test(who)) continue;
    count.set(who, (count.get(who) ?? 0) + 1);
  }
  const said = raw.replace(/[‎‏]/g, "").split(/\r?\n/).flatMap((line) => {
    const m = LINE_STAMP.exec(line);
    const s = m ? line.slice(m[0].length).match(SENDER) : null;
    return s ? [{ who: s[1].trim(), body: s[2] }] : [];
  });
  const top = clientIn(said) ?? [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const first = top?.split(/\s+/)[0].replace(/[^\p{L}'’-]/gu, "");
  return first && /^\p{L}/u.test(first) ? first.charAt(0).toUpperCase() + first.slice(1) : undefined;
}
