import { ReceiptIcon } from "./icons";
import { ThemeToggle } from "./ThemeToggle";

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group flex items-center gap-2.5 rounded-xl"
      aria-label="Unvague home"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime transition-transform group-hover:-rotate-6">
        <ReceiptIcon className="h-5 w-5 text-ink" />
      </span>
      <span className="font-display text-[22px] font-bold tracking-tight">
        Unvague
      </span>
    </button>
  );
}

/** Top bar (scrolls with the page). `onNew` shows a "New request" button (hidden on the home screen). */
export function Header({
  onHome,
  onNew,
}: {
  onHome: () => void;
  onNew?: () => void;
}) {
  return (
    <header className="no-print relative z-40 px-3 pt-3 sm:px-6 sm:pt-4">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 rounded-full border border-line/80 bg-white/70 py-2 pl-3 pr-2 shadow-[0_8px_30px_-12px_rgba(18,18,18,0.18)] backdrop-blur-xl sm:gap-3 sm:pl-4">
        <Logo onClick={onHome} />
        <nav className="flex items-center gap-1 sm:gap-1.5">
          <a
            href="/how"
            className="flex min-h-10 shrink-0 items-center whitespace-nowrap max-[359px]:hidden rounded-full px-2.5 text-sm font-medium sm:px-3.5 text-ink transition-colors hover:bg-white"
          >
            {/* Whole words from 400px (a 500px phone shows "How it works", not "How"). */}
            <span className="hidden min-[400px]:inline">How it works</span>
            <span aria-label="How it works" className="min-[400px]:hidden">How</span>
          </a>
          {onNew && (
            <button
              onClick={onNew}
              aria-label="New request"
              className="flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-white transition-transform hover:-translate-y-px sm:w-auto sm:px-4"
            >
              <span aria-hidden className="text-lg leading-none text-lime">
                +
              </span>
              <span className="hidden sm:inline">New request</span>
            </button>
          )}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
