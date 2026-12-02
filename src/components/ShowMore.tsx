/**
 * More of a list, on request: the items stay folded away under a "Show more" button and
 * slide open above it when pressed, the button then reading "Show less". It is a disclosure
 * button (aria-expanded, aria-controls), so focus stays on it both ways. Folded, the items are
 * inert: not tabbable and not read out.
 *
 * The slide animates the wrapper's single grid row from 0fr to 1fr, so it runs to the items'
 * real height whatever it is. While it moves (and while folded) the items are clipped; once
 * open, the clip comes off so a card's focus ring isn't cut at the edges. With reduced motion
 * asked for, it opens and closes at once (app.css). Folding back up from far down the page,
 * the button is scrolled back into view if the fold carried it off the top of the screen.
 */
import { useId, useRef, useState, type ReactNode, type TransitionEvent } from "react";

export function ShowMore<T>({ items, children }: { items: readonly T[]; children: (item: T, index: number) => ReactNode }) {
  const [open, setOpen] = useState(false);
  /** Whether the items are clipped: always, except once they have finished opening. */
  const [clipped, setClipped] = useState(true);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  if (!items.length) return null;

  const toggle = () => {
    const opening = !open;
    setOpen(opening);
    // Clipped while it moves (unclipped when it settles open); open at once, unclipped, when nothing animates.
    setClipped(!opening || animates());
  };
  const settled = (event: TransitionEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.propertyName !== "grid-template-rows") return;
    if (open) setClipped(false);
    else if (button.current && button.current.getBoundingClientRect().top < 0) button.current.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="show-more">
      <div id={id} className={`reveal${open ? " open" : ""}`} onTransitionEnd={settled} inert={!open}>
        <div className={`reveal-inner${clipped ? " clipped" : ""}`}>
          <div className="subgroup-items">{items.map((item, index) => children(item, index))}</div>
        </div>
      </div>
      <button ref={button} type="button" className="show-more-button" aria-expanded={open} aria-controls={id} onClick={toggle}>
        {/* PLACEHOLDER: wording */}
        {open ? "Show less" : `Show more (${items.length})`}
        <svg className="show-more-chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" />
        </svg>
      </button>
    </div>
  );
}

/** Whether the fold animates: not when reduced motion is asked for (app.css turns it off). */
function animates(): boolean {
  return typeof window === "undefined" || !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
