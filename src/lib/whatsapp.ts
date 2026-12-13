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

/** Returns null when the text doesn't look like a WhatsApp chat. */
export function cleanWhatsApp(raw: string): CleanedChat | null {
  const lines = raw.replace(/[‎‏]/g, "").split(/\r?\n/);
  const nonEmpty = lines.filter((l) => l.trim());
  const stamped = nonEmpty.filter((l) => ANDROID.test(l.trim()) || IOS.test(l.trim()));
  if (stamped.length < 2 || stamped.length < nonEmpty.length * 0.5) return null;

  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    const m = t.match(ANDROID) ?? t.match(IOS);
    if (m) {
      const s = m[1].match(SENDER);
      if (!s) continue; // system line: no sender
      const body = s[2].trim();
      if (!body || NOISE.test(body)) continue;
      out.push(body);
    } else if (out.length && !NOISE.test(t)) {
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
