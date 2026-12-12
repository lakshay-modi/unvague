"use client";

import { useEffect, useRef } from "react";

/**
 * The hero's background: vague client words drift in the margins, and one by one each clears
 * into what it becomes once the client answers: "ASAP" → "by 20 Dec". Under the mouse, the
 * nearest words clear at once.
 * Built for speed: each word only fades and moves (opacity and transform, run by the GPU), so
 * nothing is re-styled or re-painted per frame. Reduced motion keeps everything still.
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
    const words = Array.from(el.querySelectorAll<HTMLElement>(".vfog-word"));
    let frame = 0;
    let x = 0;
    let y = 0;
    const update = () => {
      frame = 0;
      for (const w of words) {
        const r = w.getBoundingClientRect();
        const near = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y) < 150;
        if (near !== w.classList.contains("is-near")) w.classList.toggle("is-near", near);
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      // At most once a frame, and only while the hero is near the top of the page.
      if (!frame && window.scrollY < 1200) frame = requestAnimationFrame(update);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={root} aria-hidden className="vfog absolute inset-0 hidden min-[1400px]:block">
      {WORDS.map((w, k) => (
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
          {/* Each word clears in turn: 14 words, one every ~1.6 s, on a 22 s loop. */}
          <span className="vfog-pair" style={{ ["--c" as string]: `${-((k * 7) % WORDS.length) * 1.6}s` }}>
            <span className="vfog-vague-word">“{w.vague}”</span>
            <span className="vfog-clear-word">
              <span className="vfog-tick">✓</span> {w.clear}
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}
