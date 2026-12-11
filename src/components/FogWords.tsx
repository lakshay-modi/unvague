"use client";

import { useEffect, useRef } from "react";

/**
 * The hero's background: vague client words drift in a light fog. Under the pointer the fog
 * clears and each one shows what it becomes once the client answers: "ASAP" → "by 20 Dec".
 * With no pointer (phones, before the mouse moves) a soft light wanders on its own.
 * Only transforms, opacity and a CSS mask move; reduced motion keeps everything still.
 */
const WORDS: { vague: string; clear: string; side: "l" | "r"; x: number; y: number; d: number }[] = [
  { vague: "ASAP", clear: "by 20 Dec", side: "l", x: 26, y: 170, d: 0 },
  { vague: "jaldi", clear: "10 din me", side: "r", x: 30, y: 120, d: 3 },
  { vague: "simple sa", clear: "5 pages", side: "l", x: 4, y: 270, d: 6 },
  { vague: "premium", clear: "3 sample sites", side: "r", x: 6, y: 240, d: 1 },
  { vague: "budget flexible", clear: "₹15,000", side: "l", x: 0, y: 380, d: 4 },
  { vague: "some pages", clear: "6 pages", side: "r", x: 22, y: 370, d: 7 },
  { vague: "user-friendly", clear: "book in 3 taps", side: "l", x: 10, y: 490, d: 2 },
  { vague: "quickly", clear: "by Friday", side: "r", x: 12, y: 500, d: 5 },
  { vague: "Diwali se pehle", clear: "29 Oct 2027", side: "l", x: 0, y: 600, d: 8 },
  { vague: "affordable", clear: "under ₹20k", side: "r", x: 0, y: 630, d: 3 },
  { vague: "modern", clear: "like 3 links", side: "l", x: 24, y: 710, d: 6 },
  { vague: "जल्दी", clear: "15 दिन में", side: "r", x: 28, y: 760, d: 1 },
  { vague: "etc.", clear: "all 4 listed", side: "l", x: 18, y: 830, d: 9 },
  { vague: "nice looking", clear: "matches logo", side: "r", x: 8, y: 880, d: 4 },
];

/* Words sit in the side margins, just outside the 1152px content column, never behind text. */
const EDGE = "calc(50% + 592px)";

export function FogWords() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        if (e.clientY > r.bottom + 200) return;
        el.style.setProperty("--fx", `${e.clientX - r.left}px`);
        el.style.setProperty("--fy", `${e.clientY - r.top}px`);
        el.classList.add("vfog-pointer");
      });
      clearTimeout(idle);
      // After a while without the mouse, the light goes back to wandering.
      idle = setTimeout(() => el.classList.remove("vfog-pointer"), 4000);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
      clearTimeout(idle);
    };
  }, []);

  return (
    <div ref={root} aria-hidden className="vfog absolute inset-0 hidden min-[1400px]:block">
      {(["vfog-vague", "vfog-clear"] as const).map((layer) => (
        <div key={layer} className={`${layer} absolute inset-0`}>
          {WORDS.map((w) => (
            <span
              key={w.vague}
              className="vfog-word absolute whitespace-nowrap"
              style={{
                [w.side === "l" ? "right" : "left"]: EDGE,
                [w.side === "l" ? "marginRight" : "marginLeft"]: w.x,
                top: w.y,
                animationDelay: `-${w.d * 2.3}s`,
              }}
            >
              {layer === "vfog-vague" ? (
                <span className="vfog-vague-word">“{w.vague}”</span>
              ) : (
                <span className="vfog-clear-word">
                  <span className="vfog-tick">✓</span> {w.clear}
                </span>
              )}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
