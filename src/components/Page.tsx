/**
 * The page frame and link helper, from meltysite's site/src/Page.tsx without the sidebar:
 * melty.here is one page, so a slim header carries the site name instead.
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

/** The header, then one centred panel, titled. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      <header className="site-head gutter">
        <span className="logo">{SITE_NAME}</span>
      </header>
      <main id="content" className="stage gutter" tabIndex={-1}>
        <section className="panel wide" aria-labelledby="panel-title">
          <h1 id="panel-title">{title}</h1>
          {children}
        </section>
      </main>
    </>
  );
}
