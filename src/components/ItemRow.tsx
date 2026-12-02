/**
 * The compact item (docs/events-resources-design.md, section 3): no media slot, just the
 * heading, a badge and a quiet note, and it opens the same modal an ItemCard does. The
 * events page's `ONLINE SERIES` is rows, and views.css gives a narrow screen's ItemCard the
 * same shape.
 */
import type { ReactNode } from "react";
import { ModalButton } from "./Modal.tsx";

export function ItemRow({ heading, badge, note, titleId, content }: { heading: string; badge?: string; note?: string; titleId: string; content: (close: () => void) => ReactNode }) {
  const label = (
    <>
      <span className="item-text">
        <strong className="item-heading">{heading}</strong>
      </span>
      {(badge || note) && (
        <span className="item-meta">
          {badge && <span className="item-badge">{badge}</span>}
          {note && <span className="item-note">{note}</span>}
        </span>
      )}
    </>
  );
  return <ModalButton label={label} className="item-row" titleId={titleId} content={content} />;
}
