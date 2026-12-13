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

/**
 * Words a real request is made of: everyday English and Hinglish, and the words of the trade.
 * Not a dictionary; just enough that a request almost always has several of them and keyboard
 * mashing or filler text has none.
 */
const KNOWN = new Set(
  (
    // English, most frequent
    "a an the and or but if so to of in on at for from with by as is are was were be been am do does did have has had will would can could " +
    "should shall may might must need needs needed want wants wanted like would i me my mine we us our you your he she it its they them their " +
    "this that these those there here what which who when where why how all any some no not only also just very more most less much many few " +
    "one two three four five six seven eight nine ten first new old good great nice small big simple basic quick quickly soon asap urgent " +
    "please make made build create design get got give send share help work done finish start ready before after by until within days day " +
    "week weeks month months year today tomorrow next last date time deadline budget price cost rs inr rupees lakh thousand k per about around " +
    "under max approx company business shop store brand client customer customers people users team our friend " +
    // the trade
    "website site web page pages landing app apps android ios iphone mobile logo branding brand identity card cards visiting business " +
    "content copy text photos images pictures video videos blog post posts article articles social media instagram facebook youtube reels " +
    "seo google domain hosting email form contact booking bookings payment payments online order orders delivery menu gallery portfolio " +
    "login signup account admin dashboard ecommerce cart checkout product products catalogue catalog feature features section sections " +
    "modern clean premium professional stylish minimal fresh responsive fast secure dark light colour color colors colours font fonts " +
    "redesign update fix bug bugs version launch live publish upload print packaging menu restaurant cafe café salon gym clinic school " +
    "bakery boutique studio agency startup hotel shop kirana store coaching academy wedding " +
    // Hinglish
    "mujhe humein hume hum aap aapka aapki apna apni mera meri hamara chahiye chahiye chaiye chahte hai hain tha thi ho hona karna karo kar " +
    "karke kardo karwana banana banwana bana banao bhai bhaiya ji ke ki ka ko se me mein main par pe liye wala wali wale sa si aur ya bhi " +
    "nahi nahin jaldi din hafte mahine tak pehle baad kitna kitne kya kab kaise acha accha achha badiya badhiya sundar sasta dukaan " +
    "dukan kaam paisa paise rupaye hazaar hazar ek do teen char paanch das bees"
  ).split(/\s+/),
);

const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
/** Typed nonsense: no vowel ("zzz"), a long run of consonants ("asdkjh"), a run along the keyboard ("asdf"). */
const MASHED = (w: string) =>
  !/[aeiouy]/.test(w) || /[^aeiouy\d]{5,}/.test(w) || /(.)\1{2,}/.test(w) || (w.length >= 4 && ROWS.some((r) => r.includes(w)));
/** "designs" and "bookings" count as their known singular. */
const isKnown = (w: string) => KNOWN.has(w) || KNOWN.has(w.replace(/s$/, "")) || KNOWN.has(w.replace(/es$/, ""));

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
  // Only Latin-script text is judged word by word; Hindi and other scripts go through.
  const latin = words.filter((w) => /^[a-z\d]+$/.test(w));
  if (latin.length < words.length * 0.8) return null;
  const real = latin.filter((w) => isKnown(w) || /\d/.test(w));
  const lorem = /\blorem\b|\bipsum\b|\bdolor sit\b/.test(text.toLowerCase());
  const mashed = latin.filter((w) => !isKnown(w) && MASHED(w)).length / Math.max(1, latin.length);
  // No known word at all is nonsense only when it also looks typed at random or is all tiny words,
  // so "tshirt designs" or a brand name still goes through.
  // Unreadable: not a known word, small talk ("plz") or a figure, and typed at random or vowel-less
  // and short ("wxyz", "kthx"). Most words unreadable is not a request, even beside "website" and "asap".
  const unreadable = latin.filter((w) => !isKnown(w) && !SMALL_TALK.has(w) && !/\d/.test(w) && (MASHED(w) || (w.length <= 4 && !/[aeiou]/.test(w)))).length;
  const nonsense =
    real.length === 0
      ? lorem || mashed >= 0.5 || latin.every((w) => w.length <= 3)
      : (latin.length >= 4 && real.length / latin.length < 0.25 && (lorem || mashed >= 0.3)) || (latin.length >= 4 && unreadable / latin.length > 0.5);
  if (lorem && real.length < 3) {
    return "That looks like placeholder text (lorem ipsum), not a client’s request. Paste what the client actually wrote, for example: “Need a website for my café by 20 December, budget ₹20,000.”";
  }
  if (nonsense) {
    return "This doesn’t look like a client’s message: most of it isn’t real words. Paste what the client actually wrote, for example: “Need a website for my café by 20 December, budget ₹20,000.”";
  }
  return null;
}
