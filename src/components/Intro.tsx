import { ReceiptIcon } from "./icons";

const INTRO_KEY = "unvague-intro";

/**
 * Runs in <head> before the first paint. The opening screen plays once per browser tab, on the
 * home page only, and never for people who turn motion off; otherwise html gets "no-intro".
 * After it has played, "no-intro" is set too, so coming back home doesn't replay it.
 */
export const INTRO_SCRIPT = `(function(){var h=document.documentElement,s=true;try{s=location.pathname!=="/"||!!sessionStorage.getItem("${INTRO_KEY}")||matchMedia("(prefers-reduced-motion: reduce)").matches;if(!s)sessionStorage.setItem("${INTRO_KEY}","1")}catch(e){}if(s)h.classList.add("no-intro");else setTimeout(function(){h.classList.add("no-intro")},1700)})()`;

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
