/**
 * What the Info button shows: a few lines about melty.here, written by the site's owner.
 *
 * While this is null, the Info button isn't shown at all (no placeholder text goes live).
 * To turn it on, replace null with the content, e.g.:
 *
 *   export const SITE_INFO: ReactNode = (
 *     <>
 *       <p>melty.here lists Melty Blood events ...</p>
 *       <p>Run an event? ...</p>
 *     </>
 *   );
 *
 * It renders inside the site's modal, as plain JSX: paragraphs, links (use ExternalLink from
 * components/Page.tsx for links that leave the site), lists.
 */
import type { ReactNode } from "react";

export const SITE_INFO: ReactNode = null;
