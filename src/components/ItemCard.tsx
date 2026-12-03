/**
 * One item you can open (meltysite's docs/events-resources-design.md, section 3): a media slot, the
 * item's function as an uppercase heading, its supporting lines, and a badge with a quiet
 * note beside it. The whole card is the button that opens the item's modal — the site's one
 * modal (Modal.tsx), unchanged.
 *
 * `blurb` is the clamped line (section 3, 2026-12-01): one line of the item's own words, cut
 * with an ellipsis where they do not fit, with the whole text in the modal — the events page
 * puts the event's description there and the resources page its resource's blurb, which is
 * one component feature and not two. It is held to a single line by views.css, so a long
 * description and a long unbroken token both stop at the card's edge.
 *
 * `media` is a ReactNode so each page fills the slot its own way and this component stays
 * ignorant of what went in: the events page puts two square boxes there — the event's icon,
 * then its date — and the resources page one image or icon block. The slot imposes no ratio
 * of its own (section 9, amended 2026-12-01: that was the resources page's 16:9, and it is
 * not this component's to impose), so the page's own content sizes and frames itself. The
 * caller decides what the slot means to a screen reader (an image that only decorates the
 * card carries alt=""); nothing here hides it. Below the two-up breakpoint views.css tightens
 * the card for a phone.
 */
import type { ReactNode } from "react";
import { ModalButton } from "./Modal.tsx";

export function ItemCard({
  media,
  heading,
  lines,
  blurb,
  badge,
  note,
  aside,
  className,
  titleId,
  content,
}: {
  media: ReactNode;
  heading: string;
  lines?: readonly (string | undefined)[];
  blurb?: string;
  badge?: string;
  note?: string;
  /** The card's right side drawn by the page, in place of the badge and note (melty.here's series cards). */
  aside?: ReactNode;
  /** Classes added to the card's own (`item-card`), for a page's layout of one kind of card. */
  className?: string;
  titleId: string;
  content: (close: () => void) => ReactNode;
}) {
  const shown = (lines ?? []).filter((line): line is string => Boolean(line));
  const label = (
    <>
      <span className="item-media">{media}</span>
      <span className="item-text">
        <strong className="item-heading">{heading}</strong>
        {shown.map((line, index) => (
          <span key={index} className="item-sub">{line}</span>
        ))}
        {blurb && <span className="item-sub item-blurb">{blurb}</span>}
      </span>
      {aside ? (
        <span className="item-meta item-aside">{aside}</span>
      ) : (
        (badge || note) && (
          <span className="item-meta">
            {badge && <span className="item-badge">{badge}</span>}
            {note && <span className="item-note">{note}</span>}
          </span>
        )
      )}
    </>
  );
  return <ModalButton label={label} className={className ? `item-card ${className}` : "item-card"} titleId={titleId} content={content} />;
}
