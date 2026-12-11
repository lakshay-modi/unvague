/**
 * Stops a greeting from becoming a project. "hi", "hello bhai", "namaste ji", "ok thanks" or
 * "test" have nothing to read, so the app asks for the actual request instead of building a
 * brief where every decision is "missing".
 */
const SMALL_TALK = new Set(
  (
    "hi hii hiii hiiii hey heyy heyyy hello helo hello hallo hola yo sup namaste namaskar namaskaar salaam " +
    "ok okay okk k kk thanks thank thx ty you u test testing tested hmm hm hmmm good morning evening afternoon night gm gn " +
    "bhai bro sir madam maam mam ji dear there all team guys how are r what whats up kaise kaisa ho hai kya haal " +
    "please pls plz yes no ha haan nahi han " +
    "नमस्ते नमस्कार हेलो हाय हैलो भाई जी सर ठीक है कैसे हो धन्यवाद शुक्रिया"
  ).split(/\s+/),
);

/** A message to show instead of reading, or null when the text looks like a real request. */
export function notARequest(text: string): string | null {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s']/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/'/g, ""))
    .filter(Boolean);
  if (words.length === 0 || words.every((w) => SMALL_TALK.has(w))) {
    const said = text.trim().length <= 24 ? `“${text.trim()}” is` : "That looks like";
    return `${said} a greeting, not a request yet. Paste what the client asked for, for example: “Need a website for my café by 20 December, budget ₹20,000.”`;
  }
  return null;
}
