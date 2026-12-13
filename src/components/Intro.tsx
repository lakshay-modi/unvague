import { ReceiptIcon } from "./icons";

/** The key older versions kept to play the opening screen once per visit: cleared, it isn't used. */
const OLD_KEY = "unvague-intro";

/**
 * Runs in <head> before the first paint. The opening screen plays on every load of the home page,
 * on any screen: 1.7 s, or 0.9 s as a plain fade for people who turn motion off. The first click,
 * tap, key or wheel ends it at once; clicks also pass straight through it. On other pages, html
 * gets "no-intro".
 */
export const INTRO_SCRIPT = `(function(){var h=document.documentElement;try{localStorage.removeItem("${OLD_KEY}")}catch(e){}if(location.pathname!=="/"){h.classList.add("no-intro");return}var calm=false;try{calm=matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){}var end=function(){h.classList.add("no-intro")};setTimeout(end,calm?900:1700);["pointerdown","keydown","touchstart","wheel"].forEach(function(t){addEventListener(t,end,{once:true,capture:true,passive:true})})})()`;

/**
 * The opening screen: the logo on a dark screen, "Unvague" rising letter by letter and a lime
 * loading bar drawing in underneath, then it fades into the home page (1.5 s in all; with motion
 * turned off, the logo and name simply fade out after half a second).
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
