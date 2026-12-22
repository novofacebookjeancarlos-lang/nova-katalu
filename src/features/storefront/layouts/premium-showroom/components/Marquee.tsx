import { useReducedMotion } from "motion/react";
import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";

/** Infinite neon ticker. Pauses on hover and has a pause control; it starts paused when reduced motion is on. */
export function Marquee({ items }: { items: readonly string[] }) {
  const reduced = useReducedMotion() ?? false;
  const [mounted, setMounted] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  useEffect(() => setMounted(true), []);
  const paused = choice ?? (mounted && reduced);
  const run = Array.from({ length: 6 }, () => items).flat();

  const copy = (
    <div className="flex shrink-0 items-center">
      {run.map((t, i) => (
        <span key={i} className="flex shrink-0 items-center gap-6 pr-6 text-[13px] font-black uppercase italic leading-none tracking-[0.06em]">
          {t}
          <span className="size-1.5 rounded-full bg-[var(--sr-ink)]" />
        </span>
      ))}
    </div>
  );

  return (
    <footer className="group absolute inset-x-0 bottom-0 z-30 flex h-9 items-center overflow-hidden border-t border-[var(--sr-ink)] bg-[var(--sr-neon)] text-[var(--shop-on-primary,#0b0b0b)]">
      <p className="sr-only">{items.join(". ")}</p>
      <div
        aria-hidden
        data-ticker-play={choice===false||undefined}
        className={`marquee-track flex w-max ${paused ? "[animation-play-state:paused]" : ""} group-hover:[animation-play-state:paused]`}
      >
        {copy}
        {copy}
      </div>
      <button
        type="button"
        onClick={() => setChoice(!paused)}
        aria-label={paused ? "Reproduzir faixa" : "Pausar faixa"}
        className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center border-l border-[var(--sr-ink)] bg-[var(--sr-neon)] transition-colors hover:bg-[var(--sr-ink)] hover:text-[color:var(--sr-neon)] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--sr-ink)]"
      >
        {paused ? <Play aria-hidden size={14} fill="currentColor" /> : <Pause aria-hidden size={14} fill="currentColor" />}
      </button>
    </footer>
  );
}
