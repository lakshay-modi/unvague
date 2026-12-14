"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Draft, ReplyState } from "@/lib/drafts";
import { maskText, unmaskText } from "@/lib/engine/mask";
import {
  assemble,
  basisOf,
  changedLines,
  checkAiReply,
  cleanAiReply,
  clientNameOf,
  confirmedLines,
  detectLang,
  detectStyle,
  detectTone,
  replyPlan,
  mailtoFits,
  mailtoLink,
  questionsForTone,
  templateReply,
  whatsappLink,
  type AiReply,
  type Reply,
  type ReplyInput,
  type ReplyLang,
  type ReplyStyle,
  type ReplyTone,
} from "@/lib/reply";
import { brandOf } from "@/lib/engine/requests";
import { askIn } from "@/lib/phrasing";
import { ChatIcon, CheckIcon, CopyIcon, MailIcon } from "./icons";

const PROFILE_KEY = "unvague:profile";
type Profile = { name: string; business: string };

function readProfile(): Profile {
  if (typeof window === "undefined") return { name: "", business: "" };
  try {
    return { name: "", business: "", ...JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "{}") };
  } catch {
    return { name: "", business: "" };
  }
}

/** Ready-to-send reply: WhatsApp (informal, client's language) or email (formal), built from the brief and the questions. */
export function ReplyPanel({
  draft,
  onReply,
  copy,
  copied,
}: {
  draft: Draft;
  onReply: (r: ReplyState) => void;
  copy: (t: string, label: string) => Promise<boolean> | void;
  copied: string | null;
}) {
  const state = draft.reply ?? {};
  // The channel, tone and client's name come from the message unless the user changes them.
  const style: ReplyStyle = state.style ?? detectStyle(draft.sources);
  const detected = useMemo(() => detectLang(draft.sources), [draft.sources]);
  const toneWritten = useMemo(() => detectTone(draft.sources), [draft.sources]);
  // An email is formal unless the user picks otherwise; WhatsApp mirrors how the client wrote.
  // Short (five questions at most) is the user's pick: a client who wrote tersely still gets every
  // question, in a friendly reply; the Short button notes how they wrote.
  const tone: ReplyTone = state.tone ?? (style === "email" ? "formal" : toneWritten === "short" ? "friendly" : toneWritten);
  const namedIn = useMemo(() => clientNameOf(draft.sources), [draft.sources]);
  const clientName = state.clientName ?? namedIn;
  const clientBusiness = useMemo(() => brandOf(draft.sources.map((x) => x.text).join("\n")), [draft.sources]);
  const [showChanges, setShowChanges] = useState(false);
  // Each style has its own language: WhatsApp follows the client, an email is English unless changed.
  const lang: ReplyLang = style === "email" ? (state.emailLang ?? "english") : (state.lang ?? detected);
  const [profile, setProfile] = useState<Profile>(readProfile);
  const [namesOpen, setNamesOpen] = useState(() => Boolean(state.clientName || profile.name || profile.business));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Each question said in the reply's language.
  const replyLang: ReplyLang = lang;
  const contacts = draft.brief.contacts ?? draft.analysis.contacts ?? [];
  const phone = contacts.find((c) => c.kind === "phone")?.value;
  const email = contacts.find((c) => c.kind === "email")?.value;
  // Short asks only the questions that matter most; the rest wait for the brief.
  const asked = questionsForTone(draft.questions, tone).map((q) => ({ q, text: askIn(q, replyLang, draft.analysis.projectType) })).filter((x) => x.text);
  const input: ReplyInput = {
    style,
    lang,
    tone,
    confirmed: confirmedLines(draft.brief, lang),
    questions: asked.map((x) => x.text),
    plan: replyPlan(asked.map((x) => x.q), draft.analysis.projectType, lang, draft.sources.map((s) => s.text).join("\n")),
    clientAsks: (draft.brief.clientAsks ?? draft.analysis.clientAsks ?? []).map((r) => r.quote),
    designOnly: draft.analysis.variant === "design" || draft.analysis.variant === "print" || draft.analysis.projectType === "branding",
    said: draft.analysis.items.flatMap((i) => (i.status === "confirmed" && i.receipt?.quote ? [i.receipt.quote] : [])).slice(0, 40),
    goal: draft.title,
    clientBusiness,
    clientName,
    userName: profile.name,
    business: profile.business,
  };
  const basis = basisOf(input);
  const saved = state.drafts?.[style];
  const stale = !!saved && saved.basis !== basis;

  const reply: Reply =
    saved?.by === "edited" && saved.text !== undefined
      ? { text: saved.text, subject: saved.subject }
      : saved?.by === "ai" && saved.parts && !stale
        ? assemble(input, saved.parts)
        : templateReply(input);
  const by = saved?.by === "edited" ? "edited" : saved?.by === "ai" && !stale ? "ai" : "template";

  const set = (patch: Partial<ReplyState>) => onReply({ ...state, ...patch });
  const setSaved = (s: NonNullable<ReplyState["drafts"]>[ReplyStyle] | undefined) =>
    set({ drafts: { ...state.drafts, [style]: s } });
  const saveProfile = (p: Profile) => {
    setProfile(p);
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
    } catch {
      /* storage can be unavailable; the fields still work for this visit */
    }
  };

  /** The AI can't be used this time: show the template (keeping anything the user typed) and say why. */
  // Once the AI has written this reply, a new tone, channel or language (or changed questions) is
  // written by the AI again, not thrown back to the template. Each version is tried once.
  const tried = useRef<string | null>(null);
  const wantsAi = !!state.useAi && by === "template" && !(saved?.by === "edited");

  const fallBack = (why: string) => {
    setNote(why);
    if (saved?.by === "ai") setSaved(undefined);
  };

  const writeWithAi = async (again = true) => {
    setBusy(true);
    setNote(null);
    tried.current = basis;
    // Personal details never reach the AI: mask the brief and questions, put them back after.
    let map: Record<string, string> = {};
    const mask = (t: string) => {
      const m = maskText(t, map);
      map = m.map;
      return m.text;
    };
    // "Write it again": the next version, told what the last one said so it reads differently.
    // A new tone, channel or language is a first draft in that voice, not a rewrite of the old one.
    const rewrite = again && saved?.by === "ai" && !stale;
    const variant = rewrite ? (saved.variant ?? 0) + 1 : 0;
    const before = rewrite && saved.parts ? [saved.parts.goalLine, saved.parts.opening, saved.parts.nextStep, ...saved.parts.questions].filter(Boolean).join("\n") : "";
    const body = {
      style,
      lang,
      tone,
      confirmed: input.confirmed.map(mask),
      questions: input.questions.map(mask),
      plan: input.plan,
      clientAsks: (input.clientAsks ?? []).map(mask),
      goal: mask(input.goal ?? ""),
      clientBusiness: input.clientBusiness ?? "",
      said: (input.said ?? []).map((t) => mask(t).slice(0, 300)),
      designOnly: !!input.designOnly,
      variant,
      avoid: mask(before),
    };
    try {
      const ctrl = new AbortController();
      // The server may retry once with the checker's reasons, so allow it the time.
      const timer = setTimeout(() => ctrl.abort(), 50_000);
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      }).finally(() => clearTimeout(timer));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) {
        // Why the checker turned the draft down, for whoever is debugging (the brief is the user's own).
        if (Array.isArray(data.reasons) && data.reasons.length) console.warn("[Unvague] AI draft rejected:", data.reasons);
        fallBack(data.message || "The AI is unavailable, so this is the template.");
        return;
      }
      const raw = data.reply as AiReply;
      const parts = cleanAiReply({
        subject: unmaskText(raw.subject, map),
        opening: unmaskText(raw.opening, map),
        nextStep: unmaskText(raw.nextStep, map),
        questions: raw.questions.map((q) => unmaskText(q, map)),
        ...(raw.goalLine !== undefined ? { goalLine: unmaskText(raw.goalLine, map) } : {}),
        ...(raw.defaults ? { defaults: raw.defaults.map((q) => unmaskText(q, map)) } : {}),
        ...(raw.answers ? { answers: raw.answers.map((q) => unmaskText(q, map)) } : {}),
      });
      // Checked again here, against the real brief, before it is shown.
      const problems = checkAiReply(input, parts);
      if (problems.length) {
        console.warn("[Unvague] AI draft rejected in the browser:", problems);
        fallBack("The AI draft mentioned something that isn’t in the brief, so this is the template.");
        return;
      }
      onReply({ ...state, useAi: true, drafts: { ...state.drafts, [style]: { by: "ai", parts, basis, variant } } });
      setShowChanges(true);
    } catch {
      fallBack("Couldn’t reach the AI, so this is the template.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!wantsAi || busy || tried.current === basis) return;
    void writeWithAi(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the version asked for changes
  }, [wantsAi, basis, busy]);

  const copyLabel = style === "whatsapp" ? "Message copied" : "Email copied";
  const fullText = style === "email" && reply.subject ? `Subject: ${reply.subject}\n\n${reply.text}` : reply.text;
  const field = "min-h-11 rounded-xl border border-line bg-paper px-3 text-[15px] text-ink outline-none focus:border-ink";

  return (
    <section aria-labelledby="reply-title" className="flex flex-col gap-4 rounded-[28px] border border-line bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="reply-title" className="font-display text-3xl font-bold tracking-tight">
          Ready-to-send reply
        </h2>
        <span className="text-sm text-ink-3">
          {style === "email" ? "only confirmed points and the questions above" : "only the questions above; the email also lists what’s confirmed"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Reply style" className="flex rounded-2xl bg-paper p-1">
          {(
            [
              ["whatsapp", "WhatsApp"],
              ["email", "Email"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="radio"
              aria-checked={style === k}
              onClick={() => {
                setNote(null);
                set({ style: k });
              }}
              className={`min-h-10 rounded-xl px-4 text-sm font-semibold transition-colors ${style === k ? "bg-ink text-white" : "text-ink-2 hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          Language
          <select
            value={lang}
            onChange={(e) => set(style === "email" ? { emailLang: e.target.value as ReplyLang } : { lang: e.target.value as ReplyLang })}
            className="min-h-10 rounded-xl border border-line bg-paper px-2 text-ink"
          >
            <option value="english">English</option>
            <option value="hinglish">Hinglish</option>
          </select>
          {lang === detected && <span className="text-xs text-ink-3">(as the client wrote)</span>}
        </label>
        <div role="radiogroup" aria-label="Tone" className="flex rounded-2xl bg-paper p-1">
          {(
            [
              ["friendly", "Friendly"],
              ["formal", "Formal"],
              ["short", "Short"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="radio"
              aria-checked={tone === k}
              title={k === toneWritten ? "How the client wrote" : undefined}
              onClick={() => {
                setNote(null);
                set({ tone: k });
              }}
              className={`min-h-10 rounded-xl px-3 text-sm font-semibold transition-colors ${tone === k ? "bg-ink text-white" : "text-ink-2 hover:text-ink"}`}
            >
              {label}
              {k === toneWritten && <span className="sr-only"> (how the client wrote)</span>}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setNamesOpen((o) => !o)}
        aria-expanded={namesOpen}
        aria-controls="reply-names"
        className="flex min-h-10 w-fit items-center gap-2 rounded-xl text-sm font-medium text-ink-2 hover:text-ink"
      >
        <span aria-hidden className={`inline-block transition-transform ${namesOpen ? "rotate-90" : ""}`}>›</span>
        {namesOpen
          ? "Names for the greeting and sign-off"
          : clientName || profile.name
            ? `Names: ${[clientName && `to ${clientName}`, profile.name && `from ${profile.name}`].filter(Boolean).join(", ")}`
            : "Add names (optional)"}
      </button>
      <div id="reply-names" hidden={!namesOpen} className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Client’s name
          <input
            value={clientName ?? ""}
            onChange={(e) => set({ clientName: e.target.value })}
            placeholder="Optional"
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Your name
          <input value={profile.name} onChange={(e) => saveProfile({ ...profile, name: e.target.value })} placeholder="Saved in this browser" className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Your business
          <input value={profile.business} onChange={(e) => saveProfile({ ...profile, business: e.target.value })} placeholder="Optional" className={field} />
        </label>
      </div>

      {style === "email" && (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Subject
          <input
            value={reply.subject ?? ""}
            onChange={(e) => setSaved({ by: "edited", text: reply.text, subject: e.target.value, basis })}
            className={field}
          />
        </label>
      )}
      <label className="sr-only" htmlFor="reply-text">
        Message to send
      </label>
      {by === "ai" && showChanges && (
        <div data-reply-changes className="rounded-2xl border border-line-2 bg-paper p-4 text-[15px] leading-relaxed">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-3">
            <span>
              <mark className="rounded bg-lime-soft px-1 text-ink">Highlighted</mark> lines are new or reworded compared with the template.
            </span>
            <button type="button" onClick={() => setShowChanges(false)} className="font-semibold text-ink underline underline-offset-2">
              Edit the message
            </button>
          </div>
          {(() => {
            const marks = changedLines(reply.text, templateReply(input).text);
            return reply.text.split("\n").map((l, i) =>
              l.trim() ? (
                <p key={i} className={`whitespace-pre-wrap ${marks[i] ? "-mx-1 rounded bg-lime-soft px-1 dark:text-ink" : ""}`} data-changed={marks[i] || undefined}>
                  {l}
                </p>
              ) : (
                <div key={i} className="h-3" />
              ),
            );
          })()}
        </div>
      )}
      <textarea
        hidden={by === "ai" && showChanges}
        id="reply-text"
        value={reply.text}
        rows={Math.min(22, reply.text.split("\n").length + 2)}
        onChange={(e) => setSaved({ by: "edited", text: e.target.value, subject: reply.subject, basis })}
        className="w-full resize-y rounded-2xl border border-line-2 bg-paper p-4 text-[15px] leading-relaxed text-ink outline-none focus:border-ink"
      />

      <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-2">
        <span
          className={`rounded-full px-2.5 py-0.5 font-semibold ${
            by === "ai" ? "bg-ok-bg text-ok" : by === "edited" ? "bg-lime-soft text-[#3b4a00]" : "bg-paper text-ink-2"
          }`}
        >
          {by === "ai" ? "Written by AI, checked by code" : by === "edited" ? "Edited by you" : "Template"}
        </span>
        {note && by !== "template" && note}
        {by === "ai" && !note && "Every price, date and number is in the brief or the questions."}
        {by === "ai" && !showChanges && (
          <button type="button" onClick={() => setShowChanges(true)} className="font-semibold text-ink underline underline-offset-2">
            Show what the AI changed
          </button>
        )}
        {by === "template" &&
          (note ??
            (stale && saved?.by === "ai"
              ? busy
                ? "Writing it again with the AI for the new tone or questions…"
                : "The questions changed after the AI wrote this, so this is the template. Write it again if you like."
              : "Clean and ready to send, or let the AI write it in a warmer tone."))}
        {stale && saved?.by === "edited" && " The questions changed after you edited this."}
      </p>

      {style === "email" && !mailtoFits(reply, email) && (
        <p data-mail-too-long className="rounded-xl bg-warn-bg px-3 py-2 text-[13px] font-medium leading-snug text-warn">
          This email is too long to hand to a mail app in one link. “Copy email, then open mail app” copies it first, then opens a new email with the subject filled in: paste the email into it (Ctrl+V, or press and hold, then Paste).
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => writeWithAi()}
          disabled={busy || input.questions.length === 0}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 font-semibold text-white disabled:opacity-50 sm:w-auto"
        >
          {busy ? "Writing…" : by === "ai" ? "Write it again" : "Write it with AI"}
        </button>
        {saved && (
          <button
            onClick={() => {
              setNote(null);
              setSaved(undefined);
            }}
            className="flex min-h-12 w-full items-center justify-center rounded-2xl border border-line px-5 font-medium hover:border-ink sm:w-auto"
          >
            Use the template
          </button>
        )}
        <button
          onClick={() => copy(fullText, copyLabel)}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-lime px-5 font-semibold text-ink sm:w-auto"
        >
          {copied === copyLabel ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
          {copied === copyLabel ? "Copied" : style === "whatsapp" ? "Copy message" : "Copy email"}
        </button>
        {style === "email" && !mailtoFits(reply, email) ? (
          // Too long for a mail link: copy first, and open the mail app only once the copy worked,
          // so the client never gets a cut-off email.
          <button
            type="button"
            onClick={async () => {
              if (await copy(reply.text, "Email copied. Paste it into the new email (Ctrl+V).")) window.location.assign(mailtoLink(reply, email, true));
            }}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-line px-5 font-medium hover:border-ink sm:w-auto"
          >
            <MailIcon className="h-4 w-4" /> Copy email, then open mail app
            {email && <span className="font-mono text-xs text-ink-3">to {email}</span>}
          </button>
        ) : (
        <a
          href={style === "whatsapp" ? whatsappLink(reply.text, phone) : mailtoLink(reply, email)}
          target={style === "whatsapp" ? "_blank" : undefined}
          rel="noopener noreferrer"
          // The link opens the app; copying too means nothing is lost if no app is set up for it.
          onClick={() => copy(fullText, style === "whatsapp" ? "Opening WhatsApp. The message is copied too." : "Opening your mail app. The email is copied too.")}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-line px-5 font-medium hover:border-ink sm:w-auto"
        >
          {style === "whatsapp" ? (
            <>
              <ChatIcon className="h-4 w-4" /> Open in WhatsApp
              {phone && <span className="font-mono text-xs text-ink-3">to {phone}</span>}
            </>
          ) : (
            <>
              <MailIcon className="h-4 w-4" /> Open in mail app
              {email && <span className="font-mono text-xs text-ink-3">to {email}</span>}
            </>
          )}
        </a>
        )}
      </div>
    </section>
  );
}
