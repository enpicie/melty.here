/**
 * The page frame and link helper, from meltysite's site/src/Page.tsx: a skip link, the
 * sidebar (here the game navigation), and the page's one <main> to the right of it.
 */
import type { ReactNode } from "react";

// PLACEHOLDER: wording (site name as shown)
export const SITE_NAME = "melty.here";

/** A link that leaves the site: opens in a new tab and carries the arrow mark. */
export function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      <span className="ext">{children}</span>
    </a>
  );
}

/** The shell: the sidebar `nav`, then one centred panel, titled. */
export function Panel({ nav, title, children }: { nav: ReactNode; title: string; children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      <div className="shell">
        {nav}
        <div className="view">
          <main id="content" className="stage gutter" tabIndex={-1}>
            <section className="panel wide" aria-labelledby="panel-title">
              <h1 id="panel-title">{title}</h1>
              {children}
            </section>
          </main>
        </div>
      </div>
    </>
  );
}
