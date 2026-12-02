/**
 * The game navigation: meltysite's sidebar (site-shared/SiteNav.tsx) on a wide screen, the
 * site name over one link per game with the current one marked. On a phone (views.css's
 * 720px) it is a top bar with the games side by side as tabs, with no Menu button: two links
 * fit, and both stay one tap away.
 *
 * They are real links (/aacc, /lumina), so they open in a new tab, copy and share like any
 * link. A plain click switches the game in place and adds a history entry, so Back returns
 * to the game you came from.
 */
import type { MouseEvent } from "react";
import { GAME_LABELS, pathForGame } from "../games.ts";
import { GAMES, type Game } from "../shared/events.ts";
import { SITE_NAME } from "./Page.tsx";

/** A click the browser should handle itself: another button, or a key asking for a new tab or window. */
function isModified(event: MouseEvent): boolean {
  return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

export function GameNav({ current, onGame }: { current: Game; onGame: (game: Game) => void }) {
  const go = (game: Game) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (isModified(event)) return;
    event.preventDefault();
    if (game !== current) {
      window.history.pushState(null, "", pathForGame(game));
      onGame(game);
    }
  };
  return (
    <aside className="side game-side">
      <div className="sidetop">
        <a className="logo" href={pathForGame(current)} onClick={go(current)}>{SITE_NAME}</a>
      </div>
      {/* PLACEHOLDER: wording (the nav's accessible name) */}
      <nav className="sidelinks" aria-label="Games">
        {GAMES.map((game) => (
          <a key={game} className="navlink" href={pathForGame(game)} aria-current={game === current ? "page" : undefined} onClick={go(game)}>
            {GAME_LABELS[game]}
          </a>
        ))}
      </nav>
    </aside>
  );
}
