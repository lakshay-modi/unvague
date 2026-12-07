"use client";

import { motion } from "motion/react";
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
      className={`mb-8 flex flex-col gap-3 ${center ? "items-center text-center" : ""}`}
    >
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
      className="mx-auto mt-24 max-w-5xl px-5 sm:px-8"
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
        {PROBLEMS.map((p, i) => (
          <motion.article
            key={p.stat}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ delay: (i % 2) * 0.08 }}
            className="flex flex-col gap-3 rounded-[24px] border border-line bg-white p-6"
          >
            <div className="flex items-baseline gap-3">
              <span className="font-display text-5xl font-[750] tracking-[-0.04em]">
                {p.stat}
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
  ["nice", "look"],
] as const;

export function VagueStrip() {
  const row = [...VAGUE, ...VAGUE];
  return (
    <section
      aria-label="Vague words Unvague flags"
      className="mt-20 overflow-hidden border-y border-line bg-white py-4"
    >
      <div className="marquee flex w-max gap-3">
        {row.map(([word, kind], i) => (
          <span
            key={i}
            aria-hidden={i >= VAGUE.length}
            className="flex shrink-0 items-center gap-2 rounded-full border border-line px-4 py-1.5"
          >
            <span className="mark-unclear font-display text-lg italic">
              “{word}”
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-3">
              {kind}
            </span>
          </span>
        ))}
      </div>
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
    label: "Ranked questions ready for WhatsApp",
    us: "One tap to copy",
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
      value: "55",
      label: "automated tests on every change",
      how: "26 unit + 29 browser tests with accessibility checks, run by GitHub Actions",
    },
    {
      value: "0",
      label: "client messages stored on a server",
      how: "No database; drafts stay in your browser",
    },
  ];
  return (
    <section
      className="mx-auto mt-24 max-w-5xl px-5 sm:px-8"
      aria-labelledby="proof-title"
    >
      <SectionHead
        n="04"
        kicker="Proof"
        title={<span id="proof-title">Measured, not promised.</span>}
        sub="Every number here comes from the running product or its repository, with how it was measured. The test sets are small and written by us, so read them as a floor, not a guarantee."
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.06 }}
            className={`flex flex-col gap-1.5 rounded-[22px] p-5 ${i === 0 ? "panel bg-ink text-white" : "border border-line bg-white"}`}
          >
            <span
              className={`font-display text-5xl font-[750] tracking-[-0.04em] ${i === 0 ? "text-lime" : ""}`}
            >
              {s.value}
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

      <div className="mt-6 overflow-x-auto rounded-[24px] border border-line bg-white" tabIndex={0} role="region" aria-label="Comparison table, scroll sideways on small screens">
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
