"use client";

import { useSyncExternalStore } from "react";
import { PAPER } from "@/lib/theme";

export const THEME_KEY = "unvague-theme";

/**
 * Phone browsers paint their own bars, and on some the strip under the bottom toolbar, in the
 * page's theme colour. It has to follow the theme: a dark bar under a light page showed as a dark
 * strip at the bottom of the screen whenever the toolbar slid in or out, as it does on every step
 * change (the page scrolls back to the top).
 */
const BAR_FN = `function(d){var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement("meta");m.name="theme-color";document.head.appendChild(m)}m.setAttribute("content",d?"${PAPER.dark}":"${PAPER.light}")}`;

/** Runs in <head> before first paint. Dark unless the visitor chose light: the site opens dark by default. */
export const THEME_SCRIPT = `(function(){var d=true;try{d=localStorage.getItem("${THEME_KEY}")!=="light"}catch(e){}document.documentElement.classList.toggle("dark",d);(${BAR_FN})(d)})()`;

function setBarColour(dark: boolean) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", dark ? PAPER.dark : PAPER.light);
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => null);

  const toggle = () => {
    const root = document.documentElement;
    const next = !root.classList.contains("dark");
    // One instant switch: every colour is a CSS variable on <html>, so the browser restyles once and
    // paints the new theme in the next frame. Transitions are held off for that change (a fade on
    // every element at once cost ~0.5 s per frame on a mid-range phone), then allowed again.
    root.classList.add("theme-switching");
    root.classList.toggle("dark", next);
    setBarColour(next);
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* storage blocked: theme still switches for this visit */
    }
  };

  // Knob position and icon come from the html.dark class via CSS, so they are right before JS loads.
  return (
    <button
      type="button"
      onClick={toggle}
      // Says what pressing it does in the current theme. Before JS knows, the theme is dark (the default).
      aria-label={dark === false ? "Switch to dark theme" : "Switch to light theme"}
      title={dark === false ? "Switch to dark theme" : "Switch to light theme"}
      className="relative flex h-10 w-[72px] shrink-0 items-center rounded-full border border-line bg-white p-1 transition-colors hover:border-ink"
    >
      <span
        aria-hidden
        className="absolute top-1 flex h-8 w-8 translate-x-0 items-center justify-center rounded-full bg-ink text-white transition-transform duration-300 dark:translate-x-8"
      >
        <span className="dark:hidden">
          <SunIcon />
        </span>
        <span className="hidden dark:inline">
          <MoonIcon />
        </span>
      </span>
      <span aria-hidden className="flex w-full justify-between px-1.5 text-ink-3">
        <SunIcon />
        <MoonIcon />
      </span>
    </button>
  );
}

/** Re-render whenever the html element's class changes (this tab or the head script). */
function subscribe(onChange: () => void) {
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
}
const isDark = () => document.documentElement.classList.contains("dark");

function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  );
}
