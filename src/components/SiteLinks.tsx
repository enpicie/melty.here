/**
 * The site's two extra links, drawn twice and shown by width (app.css):
 *   - "bar": at the right end of the game tabs' row, on desktop: Locals ↗ and Info;
 *   - "footer": under the events, full width, on phones: "Find locals near you ↗" and
 *     "About melty.here".
 * Locals leaves the site for findmyfgc.cc in a new tab. Info opens the site's modal with
 * SITE_INFO (src/info.tsx), and isn't drawn at all while that is empty.
 */
import type { ReactNode } from "react";
import { SITE_INFO } from "../info.tsx";
import { ModalBody, ModalButton } from "./Modal.tsx";
import { ExternalLink } from "./Page.tsx";

/** Where "Locals" goes: find local Melty and fighting-game events. */
export const LOCALS_URL = "https://findmyfgc.cc/";

export function SiteLinks({ variant, info = SITE_INFO }: { variant: "bar" | "footer"; info?: ReactNode }) {
  const footer = variant === "footer";
  const titleId = `site-info-${variant}`;
  return (
    <div className={`site-links site-links-${variant}`}>
      {/* PLACEHOLDER: wording */}
      <ExternalLink href={LOCALS_URL} className={footer ? "big site-link-wide" : "site-link"}>
        {footer ? "Find locals near you" : "Locals"}
      </ExternalLink>
      {info != null && info !== false && (
        <ModalButton
          className={footer ? "big site-link-wide" : "site-link"}
          // PLACEHOLDER: wording
          label={footer ? "About melty.here" : "Info"}
          titleId={titleId}
          content={(close) => (
            // PLACEHOLDER: wording
            <ModalBody titleId={titleId} title="About melty.here" onClose={close}>
              {info}
            </ModalBody>
          )}
        />
      )}
    </div>
  );
}
