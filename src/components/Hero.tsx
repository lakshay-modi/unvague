"use client";

import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { FogWords } from "./FogWords";
import { useEffect, useState } from "react";
import { ArrowIcon, CheckIcon, LockIcon, ReceiptIcon } from "./icons";

/* ---------------- Backdrop: drifting colour fields, grain and editorial grid ---------------- */

export function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1100px] overflow-hidden">
      <div className="hero-mesh absolute inset-0" />
      <div className="drift-a absolute -left-40 -top-32 h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(215,247,91,0.55),transparent_62%)] blur-2xl dark:bg-[radial-gradient(circle,rgba(215,247,91,0.16),transparent_62%)]" />
      <div className="drift-b absolute -right-40 top-10 h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(124,110,255,0.30),transparent_62%)] blur-2xl dark:bg-[radial-gradient(circle,rgba(124,110,255,0.22),transparent_62%)]" />
      <div className="drift-c absolute left-1/3 top-[420px] h-[480px] w-[480px] rounded-full bg-[radial-gradient(circle,rgba(255,170,120,0.28),transparent_62%)] blur-2xl dark:bg-[radial-gradient(circle,rgba(255,140,90,0.10),transparent_62%)]" />
      <div className="editorial-grid absolute inset-0" />
      <FogWords />
      <div className="grain absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-b from-transparent to-paper" />
    </div>
  );
}

/* ---------------- Opening animation: once per visit ---------------- */

export function Intro() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("unvague-intro")) return;
      sessionStorage.setItem("unvague-intro", "1");
    } catch {
      return;
    }
    if (reduce) return;
    const on = requestAnimationFrame(() => setShow(true));
    const off = setTimeout(() => setShow(false), 1500);
    return () => {
      cancelAnimationFrame(on);
      clearTimeout(off);
    };
  }, [reduce]);
  if (!show) return null;
  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ delay: 1.1, duration: 0.4 }}
      className="pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-[#0e0f12]"
    >
      <motion.span
        initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", bounce: 0.45, duration: 0.7 }}
        className="flex h-16 w-16 items-center justify-center rounded-2xl bg-lime"
      >
        <ReceiptIcon className="h-9 w-9 text-[#121212]" />
      </motion.span>
      <div className="flex overflow-hidden font-display text-3xl font-bold tracking-tight text-white">
        {"Unvague".split("").map((c, i) => (
          <motion.span key={i} initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ delay: 0.25 + i * 0.05, duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}>
            {c}
          </motion.span>
        ))}
      </div>
      <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.4, duration: 0.7 }} className="h-px w-48 origin-left bg-lime/70" />
    </motion.div>
  );
}

/* ---------------- Hero ---------------- */

const up = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] as const } } };

export function Hero({ onTry, onSample }: { onTry: () => void; onSample: () => void }) {
  return (
    <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-5 pb-6 pt-6 sm:px-8 sm:pt-12 lg:grid-cols-[1.05fr_1fr] lg:gap-6 lg:pt-16">
      <motion.div initial="hidden" animate="show" transition={{ staggerChildren: 0.09, delayChildren: 0.15 }} className="flex min-w-0 flex-col items-center gap-6 text-center lg:items-start lg:text-left">
        <motion.div variants={up} className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-line bg-white/70 py-1.5 pl-1.5 pr-3 text-[11.5px] sm:pr-3.5 sm:text-[13px] text-ink-2 backdrop-blur">
          <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-semibold text-lime">New</span>
          Voice notes, ready-to-send replies and work plans
        </motion.div>
        <motion.h1 variants={up} className="font-display text-[48px] font-[750] leading-[0.94] tracking-[-0.045em] sm:text-[84px] lg:text-[92px]">
          Paste the request.
          <br />
          Get the brief.
          <br />
          <span className="relative isolate inline-block dark:text-[#121212]">
            <motion.span
              aria-hidden
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ delay: 0.75, duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }}
              style={{ originX: 0 }}
              className="absolute inset-x-[-0.12em] inset-y-[0.06em] -z-10 -rotate-1 rounded-2xl bg-lime shadow-[0_10px_40px_-10px_rgba(160,200,0,0.7)]"
            />
            No guessing.
          </span>
        </motion.h1>
        <motion.p variants={up} className="max-w-xl text-[17px] leading-relaxed text-ink-2 sm:text-lg">
          Unvague reads what your client actually said, marks what is still unclear or missing, and writes the questions to send back. Every line
          quotes the client, checked word for word.
        </motion.p>
        <motion.div variants={up} className="flex flex-wrap items-center justify-center gap-3 lg:justify-start">
          <button onClick={onTry} className="group shadow-pop flex min-h-[54px] items-center gap-2.5 rounded-2xl bg-ink px-6 text-base font-semibold text-white transition-transform hover:-translate-y-0.5">
            Paste a request
            <ArrowIcon className="h-[18px] w-[18px] text-lime transition-transform group-hover:translate-x-0.5" />
          </button>
          <button onClick={onSample} className="min-h-[54px] rounded-2xl border border-line bg-white/70 px-6 text-base font-medium backdrop-blur transition-colors hover:border-ink">
            Try a Hinglish example
          </button>
        </motion.div>
        <motion.ul variants={up} className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-ink-2 lg:justify-start">
          {["Free, no sign-up", "English and Hinglish", "Nothing stored on a server"].map((t) => (
            <li key={t} className="flex items-center gap-1.5">
              <CheckIcon className="h-4 w-4 text-ok" /> {t}
            </li>
          ))}
        </motion.ul>
      </motion.div>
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
    }, 2100);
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
        <motion.div
          initial={{ opacity: 0, y: 30, rotate: -8 }}
          animate={{ opacity: 1, y: 0, rotate: -5 }}
          transition={{ delay: 0.35, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ translateZ: 30 }}
          className="float-y relative w-[94%] max-w-[380px] overflow-hidden rounded-[26px] border border-line bg-white p-4 shadow-card sm:absolute sm:left-2 sm:top-4 sm:w-[78%]"
        >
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
              const d = 1.2 + mark++ * 0.25;
              return (
                <motion.span
                  key={k}
                  initial={{ backgroundColor: "rgba(0,0,0,0)" }}
                  animate={{ backgroundColor: p.k === "c" ? "rgba(123,224,160,0.55)" : "rgba(255,214,107,0.7)" }}
                  transition={{ delay: reduce ? 0 : d, duration: 0.35 }}
                  className={`rounded px-0.5 ${p.k === "u" ? "underline decoration-[#e3a008] decoration-wavy decoration-2 underline-offset-4" : ""}`}
                >
                  {p.t}
                </motion.span>
              );
            })}
            {!reduce && (
              <motion.span
                initial={{ top: "-30%" }}
                animate={{ top: "120%" }}
                transition={{ delay: 0.9, duration: 1.4, ease: "easeInOut" }}
                className="absolute inset-x-0 h-10 bg-gradient-to-b from-transparent via-lime/60 to-transparent mix-blend-multiply dark:mix-blend-screen"
              />
            )}
          </p>
          <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-ink-3">
            <LockIcon className="h-3 w-3 text-ok" /> phone and email masked before the AI
          </div>
        </motion.div>

        {/* brief card */}
        <motion.div
          initial={{ opacity: 0, y: 40, rotate: 6 }}
          animate={{ opacity: 1, y: 0, rotate: 3 }}
          transition={{ delay: 1.6, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ translateZ: 70 }}
          className="panel relative -mt-1 ml-auto mr-3 w-[90%] max-w-[390px] rounded-[26px] bg-ink p-5 text-white shadow-[0_40px_80px_-30px_rgba(0,0,0,0.6)] sm:absolute sm:bottom-2 sm:right-2 sm:mt-0 sm:mr-0 sm:w-[80%]"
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
              <motion.li
                key={label}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: reduce ? 0 : 2.2 + i * 0.15 }}
                className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 ${k === "m" ? "border border-dashed border-[#4a4b52]" : "bg-[#1f2025]"}`}
              >
                <span className="flex items-center gap-2 font-semibold">
                  <span className={`h-2 w-2 rounded-full ${k === "c" ? "bg-[#7be0a0]" : k === "u" ? "bg-[#ffd66b]" : "border border-[#9a9da5]"}`} />
                  {label}
                </span>
                <span className="truncate font-mono text-[11px] text-[#c9cbd1]">{v}</span>
              </motion.li>
            ))}
          </ul>
        </motion.div>

        {/* floating chips */}
        <motion.span
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: reduce ? 0 : 2.9 }}
          style={{ translateZ: 110 }}
          className="absolute -top-5 right-10 z-20 sm:right-4 sm:top-6"
        >
          <span className="float-y flex items-center gap-1.5 rounded-full bg-lime px-3 py-1.5 text-xs font-semibold text-[#121212] shadow-pop [animation-delay:-2s]">
            <CheckIcon className="h-3.5 w-3.5" /> 4 quotes found word for word
          </span>
        </motion.span>
        <motion.span
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: reduce ? 0 : 3.1 }}
          style={{ translateZ: 120 }}
          className="absolute -bottom-10 left-3 z-20 sm:-bottom-4 sm:left-2"
        >
          <span className="float-y block whitespace-nowrap rounded-full border border-[#e4e4dc] bg-[#ffffff] px-3 py-1.5 text-xs font-semibold text-[#121212] shadow-card [animation-delay:-3.5s]">
            🪔 Diwali → 29 Oct 2027
          </span>
        </motion.span>
      </motion.div>
    </div>
  );
}
