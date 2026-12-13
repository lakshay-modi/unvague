import { ReceiptIcon } from "./icons";

const INTRO_KEY = "unvague-intro";

/** Loads closer together than this are one visit: the opening screen plays once per visit. */
const VISIT_MS = 30 * 60 * 1000;
/**
 * How far down the request box starts: about 840 px on wide screens, 1,300 px on narrow ones. On
 * a screen taller than that the box is on the first screen, and the opening screen would cover it.
 * The browser test "the opening screen never covers the request box" keeps these honest.
 */
const BOX_TOP_WIDE = 830;
const BOX_TOP_NARROW = 1290;

/**
 * Runs in <head> before the first paint and decides whether the opening screen plays: only for a
 * plain visit to the home page (not a direct link such as /#req, a reload or Back), at most once
 * per visit across tabs, never where the request box is already on the first screen, and never for
 * people who turn motion off. Otherwise html gets "no-intro". When it plays, the first touch, click,
 * key or scroll ends it at once.
 */
export const INTRO_SCRIPT = `(function(){var h=document.documentElement,play=false;try{var now=Date.now(),last=+localStorage.getItem("${INTRO_KEY}")||0;localStorage.setItem("${INTRO_KEY}",String(now));var nav=performance.getEntriesByType?performance.getEntriesByType("navigation")[0]:null;play=location.pathname==="/"&&!location.hash&&now-last>${VISIT_MS}&&!(nav&&nav.type!=="navigate")&&innerHeight<(innerWidth>=1024?${BOX_TOP_WIDE}:${BOX_TOP_NARROW})&&!matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){}if(!play){h.classList.add("no-intro");return}var end=function(){h.classList.add("no-intro")};setTimeout(end,1700);["pointerdown","keydown","touchstart","wheel","scroll"].forEach(function(t){addEventListener(t,end,{once:true,capture:true,passive:true})})})()`;

/**
 * The opening screen: the logo on a dark screen, "Unvague" rising letter by letter and a lime
 * loading bar drawing in underneath, then it fades into the home page (1.5 s in all).
 * Pure CSS and part of the first paint, so it shows before anything else and needs no script.
 * Clicks pass straight through it, so the page underneath is usable from the first moment.
 */
export function Intro() {
  return (
    <div
      aria-hidden
      className="intro pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-[#0e0f12]"
    >
      <span className="intro-logo flex h-16 w-16 items-center justify-center rounded-2xl bg-[#d7f75b]">
        <ReceiptIcon className="h-9 w-9 text-[#121212]" />
      </span>
      <div className="intro-word flex overflow-hidden font-display text-3xl font-bold tracking-tight text-[#f5f5f2]">
        {"Unvague".split("").map((c, i) => (
          <span key={i} style={{ animationDelay: `${0.25 + i * 0.05}s` }}>
            {c}
          </span>
        ))}
      </div>
      <div className="intro-bar h-px w-48 bg-[#d7f75b]/70" />
    </div>
  );
}
