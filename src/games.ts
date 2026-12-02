/**
 * One page per game, each at its own path, so a community can link straight to its own
 * calendar: /aacc opens AACC, /lumina Type Lumina. Any other path (/, an unknown one) opens
 * the first game and is rewritten to its path.
 */
import { GAMES, type Game } from "./shared/events.ts";

/** The path segment of each game's page. Twi Lumina gets its own when it comes out. */
export const GAME_PATHS: Readonly<Record<Game, string>> = { aacc: "aacc", lumina: "lumina" };

/** The names in the navigation and the page title. PLACEHOLDER: wording */
export const GAME_LABELS: Readonly<Record<Game, string>> = { aacc: "AACC", lumina: "Lumina" };

/** The game a path opens on: its first segment, ignoring case and a trailing slash; else the first game. */
export function gameFromPath(pathname: string): Game {
  const segment = pathname.split("/").filter(Boolean)[0]?.toLowerCase();
  return GAMES.find((game) => GAME_PATHS[game] === segment) ?? GAMES[0];
}

export function pathForGame(game: Game): string {
  return `/${GAME_PATHS[game]}`;
}
