/**
 * The page frame and link helper, from meltysite's site/src/Page.tsx without its sidebar: a
 * skip link, then one centred column holding the game tabs and, joined under them, the page's
 * one <main> panel.
 */
import type { ReactNode } from "react";

// PLACEHOLDER: wording (site name, used in the browser's title)
export const SITE_NAME = "melty.here";

/** A link that leaves the site: opens in a new tab and carries the arrow mark. */
export function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      <span className="ext">{children}</span>
    </a>
  );
}

/**
 * The game tabs (`nav`) with `actions` at the right end of their row (desktop), then the
 * panel, titled for screen readers only, with `footer` after its content (phones; app.css
 * shows one or the other by width). The skip link jumps past the tabs.
 */
export function Panel({ nav, actions, footer, title, children }: { nav: ReactNode; actions?: ReactNode; footer?: ReactNode; title: string; children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      <div className="stage gutter">
        <div className="board">
          <div className="board-top">
            {nav}
            {actions}
          </div>
          <main id="content" className="panel wide" tabIndex={-1} aria-labelledby="panel-title">
            {/* Not shown (the tabs already say which game this is), but kept for screen
                readers: it is the page's one heading and names the panel. */}
            <h1 id="panel-title" className="sr-only">{title}</h1>
            {children}
            {footer}
          </main>
        </div>
      </div>
    </>
  );
}
