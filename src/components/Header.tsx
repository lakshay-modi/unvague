import { LockIcon, ReceiptIcon } from "./icons";

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-2.5 rounded-xl" aria-label="Unvague home">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime">
        <ReceiptIcon className="h-5 w-5 text-ink" />
      </span>
      <span className="font-display text-[22px] font-bold tracking-tight">Unvague</span>
    </button>
  );
}

export function Header({ onHome, children }: { onHome: () => void; children?: React.ReactNode }) {
  return (
    <header className="no-print mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
      <Logo onClick={onHome} />
      {children}
      <div className="flex items-center gap-2">
        <a href="/how" className="flex min-h-10 items-center rounded-full px-3 text-[13px] font-medium text-ink-2 hover:bg-white hover:text-ink">
          How it works
        </a>
        <div className="hidden items-center gap-2 rounded-full border border-line bg-white px-3.5 py-2 text-[13px] text-ink-2 md:flex">
        <LockIcon className="h-4 w-4 text-ok" />
        Personal details are masked before AI
        </div>
      </div>
    </header>
  );
}
