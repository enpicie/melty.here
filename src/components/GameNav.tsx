/**
 * The game navigation: one large tab per game, sitting on the top edge of the main panel like
 * folder tabs, the current one joined to the panel. The same on every width; on a phone the
 * tabs share the width evenly. No site name: the page doesn't show one (the browser's title
 * still carries it).
 *
 * They are real links (/aacc, /lumina), so they open in a new tab, copy and share like any
 * link. A plain click switches the game in place and adds a history entry, so Back returns
 * to the game you came from.
 */
import type { MouseEvent } from "react";
import { GAME_LABELS, pathForGame } from "../games.ts";
import { GAMES, type Game } from "../shared/events.ts";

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
    // PLACEHOLDER: wording (the nav's accessible name)
    <nav className="game-tabs" aria-label="Games">
      {GAMES.map((game) => (
        <a key={game} className="game-tab" href={pathForGame(game)} aria-current={game === current ? "page" : undefined} onClick={go(game)}>
          {GAME_LABELS[game]}
        </a>
      ))}
    </nav>
  );
}
