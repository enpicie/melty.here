/**
 * The site's one modal, used by the home page's Download and Discord buttons and the events page's cards.
 *
 * A native <dialog> opened with showModal(): the browser holds focus inside, closes it on
 * Escape and makes the page behind inert. It also closes on its Close button and on a click
 * on the backdrop, and focus goes back to the button that opened it. The content is only
 * rendered while the modal is open (so the Discord invites aren't in the page until then).
 * Its look (top-anchored, phone rules) is .modal in views.css.
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

/**
 * A button that opens a modal. `titleId` names the dialog (the heading inside must carry
 * it); `content` gets a function that closes the modal.
 */
export function ModalButton({ label, className, titleId, content }: { label: ReactNode; className: string; titleId: string; content: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  // Open once the content is mounted, so showModal() can focus inside it.
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  const onClose = () => {
    setOpen(false);
    button.current?.focus();
  };
  // A click on the dialog element itself (not its content) is a click on the backdrop.
  const onClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) dialog.current?.close();
  };

  return (
    <>
      <button type="button" className={className} ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </button>
      <dialog className="modal" ref={dialog} aria-labelledby={titleId} onClose={onClose} onClick={onClick}>
        {open && content(() => dialog.current?.close())}
      </dialog>
    </>
  );
}

/** A modal's inside: an optional banner across its top, the heading (its accessible name) and Close, then the content. */
export function ModalBody({ titleId, title, onClose, banner, children }: { titleId: string; title: string; onClose: () => void; banner?: ReactNode; children: ReactNode }) {
  return (
    <div className="modal-body">
      {banner}
      <div className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="modal-close" onClick={onClose}>Close</button>
      </div>
      {children}
    </div>
  );
}
