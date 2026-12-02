/**
 * The Locals and Info links (src/components/SiteLinks.tsx): where Locals goes, and Info
 * staying hidden until there is something to show. Which variant shows at which width is
 * CSS (checked in the browser).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LOCALS_URL, SiteLinks } from "../src/components/SiteLinks.tsx";
import { EventsView } from "../src/Events.tsx";

describe("SiteLinks", () => {
  it("links Locals to findmyfgc.cc in a new tab, in both places", () => {
    expect(LOCALS_URL).toBe("https://findmyfgc.cc/");
    const bar = renderToStaticMarkup(<SiteLinks variant="bar" />);
    expect(bar).toContain('<a class="site-link" href="https://findmyfgc.cc/" target="_blank" rel="noopener noreferrer"><span class="ext">Locals</span></a>');
    const footer = renderToStaticMarkup(<SiteLinks variant="footer" />);
    expect(footer).toContain('href="https://findmyfgc.cc/" target="_blank" rel="noopener noreferrer"><span class="ext">Find locals near you</span>');
  });

  it("hides Info while the site info is empty, and shows it once there is some", () => {
    expect(renderToStaticMarkup(<SiteLinks variant="bar" />)).not.toContain("Info");
    expect(renderToStaticMarkup(<SiteLinks variant="footer" />)).not.toContain("About melty.here");
    const withInfo = renderToStaticMarkup(<SiteLinks variant="bar" info={<p>About text</p>} />);
    expect(withInfo).toMatch(/<button[^>]*class="site-link"[^>]*>Info<\/button>/);
    expect(renderToStaticMarkup(<SiteLinks variant="footer" info={<p>About text</p>} />)).toContain(">About melty.here</button>");
  });

  it("puts the bar beside the game tabs and the footer inside the panel, after the events", () => {
    const page = renderToStaticMarkup(<EventsView load={{ status: "ready", events: [] }} game="aacc" onGame={() => {}} now={0} onRetry={() => {}} />);
    const top = page.slice(page.indexOf('class="board-top"'), page.indexOf("<main"));
    expect(top).toContain("game-tabs");
    expect(top).toContain("site-links-bar");
    const main = page.slice(page.indexOf("<main"));
    expect(main.indexOf("site-links-footer")).toBeGreaterThan(main.indexOf("No events listed"));
  });
});
