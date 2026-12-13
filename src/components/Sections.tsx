"use client";

import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import evalResults from "@/data/eval-results.json";
import { CheckIcon, XIcon } from "./icons";

/* Shared numbered section heading, e.g. "01 — The problem". */
export function SectionHead({
  n,
  kicker,
  title,
  sub,
  center,
}: {
  n: string;
  kicker: string;
  title: React.ReactNode;
  sub?: string;
  center?: boolean;
}) {
  return (
    <div
      className={`relative isolate mb-8 flex flex-col gap-3 ${center ? "items-center text-center" : ""}`}
    >
      {!center && (
        // Beside the heading, never under it: the numeral rises in as the section arrives.
        <motion.span
          aria-hidden
          className="reveal ghost-num pointer-events-none absolute -top-10 right-0 -z-10 hidden select-none font-display text-[220px] font-[800] leading-none tracking-[-0.06em] lg:block"
        >
          {n}
        </motion.span>
      )}
      <span className="flex items-center gap-3 font-mono text-xs uppercase tracking-[0.14em] text-ink-3">
        {n} <span aria-hidden className="h-px w-8 bg-ink-3/60" /> {kicker}
      </span>
      <h2 className="max-w-3xl font-display text-3xl font-bold leading-[1.05] tracking-tight sm:text-[44px]">
        {title}
      </h2>
      {sub && (
        <p className="max-w-2xl text-[17px] leading-relaxed text-ink-2">
          {sub}
        </p>
      )}
    </div>
  );
}

/* Counts a number like "82.6%" up from zero when it scrolls into view. */
export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduce = useReducedMotion();
  const m = value.match(/^([\d.]+)(.*)$/);
  const target = m ? parseFloat(m[1]) : 0;
  const decimals = m && m[1].includes(".") ? m[1].split(".")[1].length : 0;
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!m || !inView || reduce || target === 0) return;
    const c = animate(0, target, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(v.toFixed(decimals) + m[2]),
    });
    return () => c.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);
  return (
    <span ref={ref}>
      <span className="sr-only">{value}</span>
      <span aria-hidden>{shown}</span>
    </span>
  );
}

/* ---------------- 01 The problem ---------------- */

const PROBLEMS = [
  {
    stat: "52%",
    claim: "of projects suffered scope creep or uncontrolled changes to scope",
    who: "PMI, Pulse of the Profession 2018",
    url: "https://www.pmi.org/learning/library/scope-creep-rising-11308",
    fix: "Unvague lists every decision the request never settles, before work starts.",
  },
  {
    stat: "47%",
    claim:
      "of unsuccessful projects missed their goals because of poor requirements management",
    who: "PMI, Pulse of the Profession, Requirements Management",
    url: "https://www.pmi.org/learning/thought-leadership/pulse/core-competency-project-program-success",
    fix: "The brief is built only from what the client actually confirmed.",
  },
  {
    stat: "55%",
    claim: "of independent researchers said client briefs lack enough context",
    who: "Independent Consultants Group survey, 2022",
    url: "https://www.research-live.com/article/news/risks-in-relationship-between-independent-researchers-and-hirers/id/5101122",
    fix: "Vague words like “ASAP” or “modern” become clear questions to send back.",
  },
  {
    stat: "31%",
    claim: "of freelancers have completed work and not been paid for it",
    who: "IPSE, Late payment in the self-employed sector",
    url: "https://www.ipse.co.uk/policy/research/financial-wellbeing/late-payment-within-the-self-employed-sector.html",
    fix: "A written brief with the client’s own words is a record both sides agreed to.",
  },
];

export function Problem() {
  return (
    <section
      className="band band-dots mx-auto mt-24 max-w-5xl px-5 sm:px-8"
      aria-labelledby="problem-title"
    >
      <SectionHead
        n="01"
        kicker="The problem"
        title={
          <span id="problem-title">
            A vague message is where most project trouble starts.
          </span>
        }
        sub="“Make it modern, need it ASAP” sounds clear until the invoice, the revisions and the arguments arrive. The numbers below come from published surveys; each links to its source."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {PROBLEMS.map((p) => (
          <motion.article
            key={p.stat}
            className="reveal spot flex flex-col gap-3 rounded-[24px] border border-line bg-white p-6"
          >
            <div className="flex items-baseline gap-3">
              <span className="bg-[linear-gradient(180deg,transparent_62%,var(--color-lime)_62%)] px-1 font-display text-6xl font-[780] tracking-[-0.05em]">
                <CountUp value={p.stat} />
              </span>
              <span className="text-[15px] leading-snug text-ink-2">
                {p.claim}
              </span>
            </div>
            <a
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-fit font-mono text-xs text-ink-3 underline underline-offset-2 hover:text-ink"
            >
              Source: {p.who} ↗
            </a>
            <p className="mt-auto flex gap-2 rounded-xl bg-paper px-3 py-2.5 text-sm text-ink">
              <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
              {p.fix}
            </p>
          </motion.article>
        ))}
      </div>
    </section>
  );
}

/* ---------------- Vague words strip ---------------- */

/** Every word appears once: no looping copy, so nothing repeats on screen. */
const VAGUE = [
  ["ASAP", "deadline"],
  ["modern", "look"],
  ["jaldi", "deadline · Hinglish"],
  ["premium", "look"],
  ["budget flexible hai", "budget · Hinglish"],
  ["quickly", "deadline"],
  ["affordable", "budget"],
  ["user-friendly", "definition of done"],
  ["accha sa", "look · Hinglish"],
  ["simple but premium", "conflict"],
  ["soon", "deadline"],
  ["some pages", "scope"],
  ["etc.", "scope"],
  ["jaisa aap theek samjho", "everything · Hinglish"],
  ["clean", "look"],
  ["minor changes", "definition of done"],
] as const;

export function VagueStrip() {
  const half = Math.ceil(VAGUE.length / 2);
  const rows = [VAGUE.slice(0, half), VAGUE.slice(half)];
  return (
    <section
      aria-label="Vague words Unvague flags"
      className="vague-strip mt-20 border-y border-line bg-white py-5"
    >
      {rows.map((row, r) => (
        // Each row glides on its own, continuously; the copy after it only closes the loop.
        <div key={r} className={`vague-row ${r ? "vague-row-b mt-3" : "vague-row-a"}`}>
          <div className="vague-track">
            {[false, true].map((copy) => (
              <ul
                key={String(copy)}
                aria-hidden={copy || undefined}
                className={`${copy ? "vague-copy " : ""}flex shrink-0 gap-3 pr-3`}
              >
                {row.map(([word, kind]) => (
                  <li
                    key={word}
                    className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-paper/60 px-4 py-1.5"
                  >
                    <span className="mark-unclear font-display text-lg italic">“{word}”</span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-3">{kind}</span>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/* ---------------- 04 Proof ---------------- */

const ROWS: {
  label: string;
  us: string;
  gpt: [boolean | null, string];
  you: [boolean | null, string];
}[] = [
  {
    label: "Every point shows the client’s exact words",
    us: "Checked by code, word for word",
    gpt: [false, "Can paraphrase or invent"],
    you: [true, "If you reread carefully"],
  },
  {
    label: "Lists decisions the request never mentions",
    us: "Checklist per project type",
    gpt: [null, "Only if you ask"],
    you: [null, "Easy to miss"],
  },
  {
    label: "Flags vague words, including Hinglish",
    us: "“ASAP”, “modern”, “jaldi”…",
    gpt: [null, "Sometimes"],
    you: [null, "Depends on the day"],
  },
  {
    label: "Ranked questions ready for WhatsApp or email",
    us: "A checked draft, one tap to send",
    gpt: [null, "With the right prompt"],
    you: [false, "Written by hand"],
  },
  {
    label: "Hides phone numbers and emails first",
    us: "Masked before the AI",
    gpt: [false, "Sends what you paste"],
    you: [true, "Nothing is sent"],
  },
  {
    label: "Still works when the AI is down",
    us: "Built-in rules take over",
    gpt: [false, "No answer"],
    you: [true, "Always"],
  },
];

function Mark({ v, text }: { v: boolean | null; text: string }) {
  return (
    <span className="flex items-start gap-2">
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
          v === true
            ? "bg-ok-bg text-ok"
            : v === false
              ? "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300"
              : "bg-warn-bg text-warn"
        }`}
      >
        {v === true ? (
          <CheckIcon className="h-3 w-3" />
        ) : v === false ? (
          <XIcon className="h-3 w-3" />
        ) : (
          <span className="text-xs font-bold leading-none">~</span>
        )}
      </span>
      <span className="text-sm text-ink-2">{text}</span>
    </span>
  );
}

/** Test counts shown on the page: update both when tests are added; the total adds itself up. */
const UNIT_TESTS = 197;
const BROWSER_TEST_RUNS = 125;

export function Proof() {
  const h = evalResults.heldout;
  const stats = [
    {
      value: `${h.receiptValidity.pct}%`,
      label: "of quotes are the client’s exact words",
      how: `${h.receiptValidity.valid}/${h.receiptValidity.total} on held-out requests, checked by code`,
    },
    {
      value: `${h.decisionAccuracy}%`,
      label: "of decisions labelled correctly",
      how: `${h.labels} labels on ${h.requests} requests never used for tuning, rules only`,
    },
    {
      value: String(UNIT_TESTS + BROWSER_TEST_RUNS),
      label: "automated tests on every change",
      how: `${UNIT_TESTS} unit tests + ${BROWSER_TEST_RUNS} browser test runs on desktop and phone, with accessibility checks, run by GitHub Actions`,
    },
    {
      value: "0",
      label: "client messages stored on a server",
      how: "No database; drafts stay in your browser",
    },
  ];
  return (
    <section
      className="band band-dots mx-auto mt-24 max-w-5xl px-5 sm:px-8"
      aria-labelledby="proof-title"
    >
      <SectionHead
        n="05"
        kicker="Proof"
        title={<span id="proof-title">Measured, not promised.</span>}
        sub="Every number here comes from the running product or its repository, with how it was measured. The test sets are small and written by us, so read them as a floor, not a guarantee."
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            className={`reveal flex flex-col gap-1.5 rounded-[22px] p-5 ${i === 0 ? "spot panel bg-ink text-white" : "spot border border-line bg-white"}`}
          >
            <span
              className={`font-display text-5xl font-[750] tracking-[-0.04em] ${i === 0 ? "text-lime" : ""}`}
            >
              <CountUp value={s.value} />
            </span>
            <span className="text-[15px] font-medium leading-snug">
              {s.label}
            </span>
            <span
              className={`mt-auto pt-2 font-mono text-[11px] leading-snug ${i === 0 ? "text-[#b8bbc2]" : "text-ink-3"}`}
            >
              {s.how}
            </span>
          </motion.div>
        ))}
      </div>

      <div
        className="mt-6 overflow-x-auto rounded-[24px] border border-line bg-white"
        tabIndex={0}
        role="region"
        aria-label="Comparison table, scroll sideways on small screens"
      >
        <table className="w-full min-w-[640px] text-left">
          <caption className="sr-only">
            Unvague compared with ChatGPT alone and reading the message yourself
          </caption>
          <thead>
            <tr className="border-b border-line text-sm">
              <th
                scope="col"
                className="w-[28%] px-5 py-4 font-medium text-ink-3"
              >
                What you need
              </th>
              <th
                scope="col"
                className="w-[24%] bg-lime/25 px-5 py-4 font-display text-lg font-bold dark:bg-lime/10"
              >
                Unvague
              </th>
              <th
                scope="col"
                className="w-[24%] px-5 py-4 font-display text-lg font-bold"
              >
                ChatGPT alone
              </th>
              <th
                scope="col"
                className="w-[24%] px-5 py-4 font-display text-lg font-bold"
              >
                Reading it yourself
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr
                key={r.label}
                className="border-b border-line-2 last:border-0"
              >
                <th scope="row" className="px-5 py-3.5 text-[15px] font-medium">
                  {r.label}
                </th>
                <td className="bg-lime/25 px-5 py-3.5 dark:bg-lime/10">
                  <Mark v={true} text={r.us} />
                </td>
                <td className="px-5 py-3.5">
                  <Mark v={r.gpt[0]} text={r.gpt[1]} />
                </td>
                <td className="px-5 py-3.5">
                  <Mark v={r.you[0]} text={r.you[1]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------------- Under the hood: clickable pipeline ---------------- */

const STAGES: { name: string; what: string; out: React.ReactNode }[] = [
  {
    name: "Read",
    what: "Text is used as is, and WhatsApp chats are stripped of timestamps and names. Screenshots are read with on-device OCR, PDFs and Word files in your browser, and voice notes are written out line by line with their times.",
    out: (
      <code>
        Hi! We need a modern website for our café, quickly. Contact ravi@cafe.in
      </code>
    ),
  },
  {
    name: "Mask",
    what: "Emails, phone numbers and UPI IDs are swapped for placeholders before anything leaves the browser.",
    out: (
      <code>
        …for our café, quickly. Contact{" "}
        <mark className="rounded bg-lime px-1 text-ink">[EMAIL_1]</mark>
      </code>
    ),
  },
  {
    name: "Analyse",
    what: "An open model on Groq’s free tier proposes points, each with a quote. Built-in rules run alongside and work alone if the AI is down.",
    out: (
      <code>{`{ status: "unclear", decision: "deadline", quote: "quickly" }`}</code>
    ),
  },
  {
    name: "Check quotes",
    what: "Code searches the original message for every quote. A point whose quote isn’t there is dropped, and the count is shown.",
    out: (
      <code>
        “quickly” <span className="text-[#7be0a0]">✓ found at 43–50</span> · “fast
        delivery”{" "}
        <span className="text-[#ff9b8a]">
          ✗ not in the message, dropped
        </span>
      </code>
    ),
  },
  {
    name: "Sort",
    what: "Each decision for the project type becomes Confirmed, Unclear or Missing. A vague word inside a phrase makes it Unclear.",
    out: <code>Confirmed 2 · Unclear 3 · Missing 4 → 22% clear</code>,
  },
  {
    name: "Brief & questions",
    what: "The brief is filled only from Confirmed points. Everything else becomes a ranked question, drafted as a WhatsApp message or a formal email ready to send.",
    out: <code>1. By what exact date do you need it? (from “quickly”)</code>,
  },
  {
    name: "Plan",
    what: "Confirmed deliverables become a dated work plan with a deadline fit check. Unanswered items stay blocked, never guessed.",
    out: <code>51 h · finishes 24 Dec · fits the 20 Jan deadline</code>,
  },
];

export function UnderTheHood() {
  const [i, setI] = useState(0);
  const s = STAGES[i];
  return (
    <section
      className="band band-glow mx-auto mt-24 max-w-5xl px-5 sm:px-8"
      aria-labelledby="hood-title"
    >
      <SectionHead
        n="04"
        kicker="Under the hood"
        title={
          <span id="hood-title">
            Seven steps, and every one leaves a trail.
          </span>
        }
        sub="Tap a step to see what it does to a real message."
      />
      <div className="rounded-[26px] border border-line bg-white/85 p-4 shadow-[0_30px_60px_-30px_rgba(18,18,18,0.25)] backdrop-blur sm:p-6">
        <div
          role="tablist"
          aria-label="Pipeline steps"
          className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        >
          {STAGES.map((st, k) => (
            <button
              key={st.name}
              role="tab"
              aria-selected={k === i}
              aria-controls="hood-panel"
              onClick={() => setI(k)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${
                k === i
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white text-ink-2 hover:border-ink hover:text-ink"
              }`}
            >
              <span
                className={`font-mono text-xs ${k === i ? "text-lime" : "text-ink-3"}`}
              >
                {String(k + 1).padStart(2, "0")}
              </span>
              {st.name}
            </button>
          ))}
        </div>
        <div
          id="hood-panel"
          role="tabpanel"
          aria-live="polite"
          className="mt-5 grid gap-4 md:grid-cols-[1fr_1.2fr]"
        >
          <motion.p
            key={`w${i}`}
            initial={{ y: 6 }}
            animate={{ y: 0 }}
            className="text-[17px] leading-relaxed text-ink-2"
          >
            {s.what}
          </motion.p>
          <motion.div
            key={`o${i}`}
            initial={{ y: 6 }}
            animate={{ y: 0 }}
            className="panel overflow-x-auto rounded-2xl bg-ink p-4 font-mono text-[13px] leading-relaxed text-[#e8e8e3]"
          >
            <span className="mb-2 block text-[11px] uppercase tracking-[0.1em] text-[#9a9da5]">
              Output
            </span>
            {s.out}
          </motion.div>
        </div>
        <div className="mt-5 flex items-center justify-between">
          <button
            onClick={() => setI((k) => Math.max(0, k - 1))}
            disabled={i === 0}
            className="min-h-10 rounded-full px-3 text-sm font-medium text-ink-2 hover:text-ink disabled:opacity-35"
          >
            ← Previous
          </button>
          <span className="font-mono text-xs text-ink-3">
            {i + 1} / {STAGES.length}
          </span>
          <button
            onClick={() => setI((k) => Math.min(STAGES.length - 1, k + 1))}
            disabled={i === STAGES.length - 1}
            className="min-h-10 rounded-full px-3 text-sm font-medium text-ink-2 hover:text-ink disabled:opacity-35"
          >
            Next →
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Who it's for ---------------- */

const PEOPLE = [
  {
    who: "Freelancers",
    pain: "Clients send three lines on WhatsApp and expect a quote by evening.",
    gets: "A brief built only from what they actually said, and the questions to send back in one tap.",
  },
  {
    who: "Small agencies",
    pain: "Account managers forward vague requests, and designers start guessing.",
    gets: "Everyone works from the same brief, with the client’s words attached to every line.",
  },
  {
    who: "Students doing client work",
    pain: "First real projects, no template for what to ask, and Hinglish messages.",
    gets: "A checklist per project type, so nothing basic gets missed, plus a work plan that fits the deadline.",
  },
];

export function WhoFor() {
  return (
    <section
      className="mx-auto mt-24 max-w-5xl px-5 sm:px-8"
      aria-labelledby="who-title"
    >
      <SectionHead
        n="06"
        kicker="Who it’s for"
        title={
          <span id="who-title">
            For whoever has to turn “make it nice” into a plan.
          </span>
        }
      />
      <div className="grid gap-3 md:grid-cols-3">
        {PEOPLE.map((p) => (
          <motion.div
            key={p.who}
            className="reveal spot flex flex-col gap-3 rounded-[24px] border border-line bg-white p-6"
          >
            <h3 className="font-display text-[22px] font-bold tracking-tight">
              {p.who}
            </h3>
            <p className="text-[15px] leading-relaxed text-ink-2">
              <span className="font-semibold text-ink">Today: </span>
              {p.pain}
            </p>
            <p className="mt-auto rounded-xl bg-paper px-3 py-2.5 text-[15px] leading-relaxed">
              <span className="font-semibold">With Unvague: </span>
              {p.gets}
            </p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
