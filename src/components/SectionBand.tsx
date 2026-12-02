/**
 * A named part of a page (meltysite's docs/events-resources-design.md, section 3): a small tag on the
 * band's top edge carrying four dots, an accent-coloured two-digit index and the name in
 * uppercase, with an optional count on the right, and the part's body below it.
 *
 * The events page and the resources page both use it, so it knows nothing about either: the
 * caller gives it the name, the index (per page, in display order, from 1), the count it
 * wants shown and what goes inside.
 */
import type { ReactNode } from "react";

/** `01`, `02`, … An index that isn't a whole number of at least 1 reads as `01`. */
export function bandIndex(index: number): string {
  const whole = Number.isFinite(index) ? Math.trunc(index) : 1;
  return String(whole < 1 ? 1 : whole).padStart(2, "0");
}

/** `id` names the band (its heading gets `<id>-title`, which names the section). */
export function SectionBand({ id, index, name, count, children }: { id: string; index: number; name: string; count?: number; children: ReactNode }) {
  const titleId = `${id}-title`;
  return (
    <section className="band" id={id} aria-labelledby={titleId}>
      <div className="band-tag">
        <span className="band-dots" aria-hidden="true">
          {[0, 1, 2, 3].map((dot) => (
            <span key={dot} className="dot" />
          ))}
        </span>
        <span className="band-index">{bandIndex(index)}</span>
        <h2 className="band-name" id={titleId}>{name}</h2>
        {count !== undefined && <span className="band-count">{count}</span>}
      </div>
      <div className="band-body">{children}</div>
    </section>
  );
}
