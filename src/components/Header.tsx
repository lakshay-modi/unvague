import { ReceiptIcon } from "./icons";

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <button onClick={onClick} className="group flex items-center gap-2.5 rounded-xl" aria-label="Unvague home">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime transition-transform group-hover:-rotate-6">
        <ReceiptIcon className="h-5 w-5 text-ink" />
      </span>
      <span className="font-display text-[22px] font-bold tracking-tight">Unvague</span>
    </button>
  );
}

/** Sticky top bar. `onNew` shows a "New request" button (hidden on the home screen). */
export function Header({ onHome, onNew }: { onHome: () => void; onNew?: () => void }) {
  return (
    <header className="no-print sticky top-0 z-40 border-b border-line/60 bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3 sm:px-8">
        <Logo onClick={onHome} />
        <nav className="flex items-center gap-1">
          <a href="/how" className="flex min-h-10 items-center rounded-full px-3.5 text-sm font-medium text-ink transition-colors hover:bg-white">
            How it works
          </a>
          {onNew && (
            <button
              onClick={onNew}
              className="flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-white transition-transform hover:-translate-y-px"
            >
              <span aria-hidden className="text-lg leading-none text-lime">+</span>
              <span>
                New<span className="hidden sm:inline"> request</span>
              </span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
