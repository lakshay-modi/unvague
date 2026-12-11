"use client";

import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { FogWords } from "./FogWords";
import { useEffect, useState } from "react";
import { ArrowIcon, CheckIcon, LockIcon } from "./icons";

/* ---------------- Backdrop: drifting colour fields, grain and editorial grid ---------------- */

export function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1100px] overflow-hidden">
      {/* The colour fields are site-wide now (Ambient); the hero adds its grid, fog words and grain. */}
      <div className="editorial-grid absolute inset-0" />
      <FogWords />
      <div className="grain absolute inset-0" />
    </div>
  );
}

/* ---------------- Hero ---------------- */

/**
 * The hero renders complete on first paint: its entrance is CSS (.rise), not script, so the
 * headline and buttons never wait for JavaScript. On phones the buttons come right after a
 * short line, so they are on the first screen.
 */
export function Hero({ onTry, onSample }: { onTry: () => void; onSample: () => void }) {
  return (
    <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-5 pb-6 pt-4 sm:px-8 sm:pt-12 lg:grid-cols-[1.05fr_1fr] lg:gap-6 lg:pt-16">
      <div className="flex min-w-0 flex-col items-center gap-5 text-center sm:gap-6 lg:items-start lg:text-left">
        <div className="rise inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-line bg-white/70 py-1.5 pl-1.5 pr-3 text-[11.5px] text-ink-2 backdrop-blur sm:pr-3.5 sm:text-[13px]">
          <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-semibold text-lime">New</span>
          Voice notes, ready-to-send replies and work plans
        </div>
        <h1 className="rise font-display text-[44px] font-[750] leading-[0.94] tracking-[-0.045em] [--d:60ms] min-[400px]:text-[48px] sm:text-[84px] lg:text-[92px]">
          {/* Phones always break after "Paste the", so the fallback font and the web font
              wrap the same way and nothing jumps when the font arrives. */}
          Paste the <br className="sm:hidden" />
          request.
          <br />
          Get the brief.
          <br />
          <span className="hl-text relative isolate inline-block">
            <span
              aria-hidden
              className="hl-sweep absolute inset-x-[-0.12em] inset-y-[0.06em] -z-10 -rotate-1 overflow-hidden rounded-2xl bg-lime shadow-[0_10px_40px_-10px_rgba(160,200,0,0.7)]"
            >
              <span className="hl-sheen absolute inset-y-0 w-1/3" />
            </span>
            No guessing.
          </span>
        </h1>
        <p className="rise max-w-xl text-[17px] leading-relaxed text-ink-2 [--d:120ms] sm:hidden">
          Reads what your client said, marks what’s unclear, and writes the questions to send back.
        </p>
        <p className="rise hidden max-w-xl text-lg leading-relaxed text-ink-2 [--d:120ms] sm:block">
          Unvague reads what your client actually said, marks what is still unclear or missing, and writes the questions to send back. Every line
          quotes the client, checked word for word.
        </p>
        <div className="rise flex w-full flex-col items-stretch gap-2.5 [--d:180ms] sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-3 lg:justify-start">
          <button onClick={onTry} className="group shadow-pop flex min-h-[52px] items-center justify-center gap-2.5 rounded-2xl bg-ink px-6 text-base font-semibold text-white transition-transform hover:-translate-y-0.5 sm:min-h-[54px]">
            Paste a request
            <ArrowIcon className="h-[18px] w-[18px] text-lime transition-transform group-hover:translate-x-0.5" />
          </button>
          <button onClick={onSample} className="min-h-[52px] rounded-2xl border border-line bg-white/70 px-6 text-base font-medium backdrop-blur transition-colors hover:border-ink sm:min-h-[54px]">
            Try a Hinglish example
          </button>
        </div>
        <ul className="rise flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-ink-2 [--d:240ms] lg:justify-start">
          {["Free, no sign-up", "English and Hinglish", "Nothing stored on a server"].map((t) => (
            <li key={t} className="flex items-center gap-1.5">
              <CheckIcon className="h-4 w-4 text-ok" /> {t}
            </li>
          ))}
        </ul>
      </div>
      <HeroVisual />
    </section>
  );
}

/* ---------------- Animated scene: chat → scan → brief ---------------- */

const CHAT: { t: string; k?: "c" | "u" }[] = [
  { t: "Bhai " },
  { t: "website chahiye", k: "c" },
  { t: " dukaan ke liye, " },
  { t: "simple sa but premium", k: "u" },
  { t: ". " },
  { t: "Online order", k: "c" },
  { t: " bhi ho. " },
  { t: "Diwali se pehle", k: "c" },
  { t: " chahiye!" },
];

function HeroVisual() {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-1, 1], [7, -7]), { stiffness: 120, damping: 18 });
  const ry = useSpring(useTransform(mx, [-1, 1], [-9, 9]), { stiffness: 120, damping: 18 });
  const [pct, setPct] = useState(0);

  useEffect(() => {
    if (reduce) {
      const id = requestAnimationFrame(() => setPct(56));
      return () => cancelAnimationFrame(id);
    }
    let v = 0;
    let tick: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      tick = setInterval(() => {
        v = Math.min(56, v + 1);
        setPct(v);
        if (v >= 56) clearInterval(tick);
      }, 22);
    }, 1300);
    return () => {
      clearTimeout(start);
      clearInterval(tick);
    };
  }, [reduce]);

  let mark = 0;
  const circ = 2 * Math.PI * 30;

  return (
    <div
      aria-hidden
      className="relative mx-auto w-full max-w-[520px] pb-12 pt-9 sm:h-[540px] sm:[perspective:1200px] sm:p-0"
      onPointerMove={(e) => {
        // Tilt follows a mouse only; on touch it would jump while scrolling.
        if (reduce || e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        mx.set(((e.clientX - r.left) / r.width) * 2 - 1);
        my.set(((e.clientY - r.top) / r.height) * 2 - 1);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
    >
      <motion.div style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }} className="relative flex w-full flex-col sm:block sm:h-full">
        {/* glow plate */}
        <div className="absolute inset-8 rounded-[40px] bg-gradient-to-br from-lime/40 via-transparent to-violet/25 blur-2xl" />

        {/* chat bubble card */}
        <div
          style={{ translate: "0 0 30px" }}
          className="hero-chat-in relative w-[94%] max-w-[380px] sm:absolute sm:left-2 sm:top-4 sm:w-[78%]"
        >
        <div className="float-y overflow-hidden rounded-[26px] border border-line bg-white p-4 shadow-card">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#25d366] font-display text-sm font-bold text-[#0b3d1f]">RK</span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold">Ravi (client)</span>
              <span className="block text-xs text-ink-3">WhatsApp · 10:42</span>
            </span>
          </div>
          <p className="relative overflow-hidden rounded-2xl rounded-tl-sm bg-[#e7f8dc] px-3.5 py-3 text-[15px] leading-relaxed text-[#1c2a12]">
            {CHAT.map((p, k) => {
              if (!p.k) return <span key={k}>{p.t}</span>;
              const d = 0.7 + mark++ * 0.2;
              return (
                <span
                  key={k}
                  style={{ "--d": `${d}s` } as React.CSSProperties}
                  className={`mark-in rounded px-0.5 ${p.k === "u" ? "bg-[rgba(255,214,107,0.7)] underline decoration-[#e3a008] decoration-wavy decoration-2 underline-offset-4" : "bg-[rgba(123,224,160,0.55)]"}`}
                >
                  {p.t}
                </span>
              );
            })}
            <span className="scan-once absolute inset-x-0 h-10 bg-gradient-to-b from-transparent via-lime/60 to-transparent mix-blend-multiply dark:mix-blend-screen" />
          </p>
          <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-ink-3">
            <LockIcon className="h-3 w-3 text-ok" /> phone and email masked before the AI
          </div>
        </div>
        </div>

        {/* brief card */}
        <div
          style={{ translate: "0 0 70px" }}
          className="hero-brief-in panel relative -mt-1 ml-auto mr-3 w-[90%] max-w-[390px] rounded-[26px] bg-ink p-5 text-white shadow-[0_40px_80px_-30px_rgba(0,0,0,0.6)] sm:absolute sm:bottom-2 sm:right-2 sm:mt-0 sm:mr-0 sm:w-[80%]"
        >
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 72 72" className="h-[72px] w-[72px] -rotate-90">
              <circle cx="36" cy="36" r="30" fill="none" stroke="#2c2d33" strokeWidth="8" />
              <circle cx="36" cy="36" r="30" fill="none" stroke="#d7f75b" strokeWidth="8" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - pct / 100)} />
            </svg>
            <div>
              <div className="font-display text-3xl font-[750] leading-none tracking-tight text-lime">{pct}%</div>
              <div className="mt-1 text-xs text-[#b8bbc2]">clear · Website brief</div>
            </div>
          </div>
          <ul className="mt-4 flex flex-col gap-2 text-[13px]">
            {[
              ["c", "Deliverable", "“website chahiye”"],
              ["c", "Deadline", "29 Oct 2027 · “Diwali se pehle”"],
              ["u", "Look and feel", "“simple sa but premium”"],
              ["m", "Budget", "Ask: what budget range?"],
            ].map(([k, label, v], i) => (
              <li
                key={label}
                style={{ "--d": `${1.2 + i * 0.12}s` } as React.CSSProperties}
                className={`hero-row-in flex items-center justify-between gap-3 rounded-xl px-3 py-2 ${k === "m" ? "border border-dashed border-[#4a4b52]" : "bg-[#1f2025]"}`}
              >
                <span className="flex items-center gap-2 font-semibold">
                  <span className={`h-2 w-2 rounded-full ${k === "c" ? "bg-[#7be0a0]" : k === "u" ? "bg-[#ffd66b]" : "border border-[#9a9da5]"}`} />
                  {label}
                </span>
                <span className="truncate font-mono text-[11px] text-[#c9cbd1]">{v}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* floating chips */}
        <span
          style={{ translate: "0 0 110px", "--d": "1.8s" } as React.CSSProperties}
          className="hero-chip-in absolute -top-5 right-10 z-20 sm:right-4 sm:top-6"
        >
          <span className="float-y flex items-center gap-1.5 rounded-full bg-lime px-3 py-1.5 text-xs font-semibold text-[#121212] shadow-pop [animation-delay:-2s]">
            <CheckIcon className="h-3.5 w-3.5" /> 4 quotes found word for word
          </span>
        </span>
        <span
          style={{ translate: "0 0 120px", "--d": "2s" } as React.CSSProperties}
          className="hero-chip-in absolute -bottom-10 left-3 z-20 sm:-bottom-4 sm:left-2"
        >
          <span className="float-y block whitespace-nowrap rounded-full border border-[#e4e4dc] bg-[#ffffff] px-3 py-1.5 text-xs font-semibold text-[#121212] shadow-card [animation-delay:-3.5s]">
            🪔 Diwali → 29 Oct 2027
          </span>
        </span>
      </motion.div>
    </div>
  );
}
