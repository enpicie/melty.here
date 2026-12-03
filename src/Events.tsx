/**
 * The page: meltysite's events page (site/src/pages/Events.tsx), ported, once per game at
 * its own path (games.ts: /aacc, /lumina), picked in the sidebar (GameNav). Region pills
 * pick the one region whose band shows; the band holds the region's next major, next
 * regional and next online event as cards and its series as rows, and a slot with no event
 * shows nothing. The regionals after the next one fold out under it ("Show more"). A card or row opens the event's modal. Added for melty.here: the game
 * navigation, the one-off online slot, and Discord invites served on request (DiscordButton).
 */
import { useEffect, useRef, useState } from "react";
import { FilterPills } from "./components/FilterPills.tsx";
import { GameNav } from "./components/GameNav.tsx";
import { ItemCard } from "./components/ItemCard.tsx";
import { ModalBody } from "./components/Modal.tsx";
import { ExternalLink, Panel, SITE_NAME } from "./components/Page.tsx";
import { SectionBand } from "./components/SectionBand.tsx";
import { ShowMore } from "./components/ShowMore.tsx";
import { SiteLinks } from "./components/SiteLinks.tsx";
import { SubGroup } from "./components/SubGroup.tsx";
import { dateBlock, eventLabel, fetchEvents, localToday, nextSeriesStart, organizerProfileUrl, proximityLine, regionBands, whenLine, type DateBlock as DateBlockText, type RegionEvents } from "./events.ts";
import { GAME_LABELS, gameFromPath, pathForGame } from "./games.ts";
import { InviteError, requestInvite } from "./invite.ts";
import { TURNSTILE_SITE_KEY, turnstileToken } from "./turnstile.ts";
import { REGION_NAMES, type Game, type PublicEvent, type RegionId } from "./shared/events.ts";

export type EventsLoad = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; events: PublicEvent[] };

/** The panel's heading for a game. PLACEHOLDER: wording */
export function panelTitle(game: Game): string {
  return `${GAME_LABELS[game]} Events`;
}

/** The browser's title for a game's page. PLACEHOLDER: wording */
export function pageTitle(game: Game): string {
  return `${panelTitle(game)} · ${SITE_NAME}`;
}

const MINUTE_MS = 60_000;
/** How old the shown events may get in an open tab before they are fetched again. */
export const REFRESH_MS = 15 * MINUTE_MS;

/** The current time, updated every `everyMs`, so what depends on it re-renders. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

export function Events() {
  const [load, setLoad] = useState<EventsLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [game, setGame] = useState<Game>(() => gameFromPath(window.location.pathname));
  const now = useNow(MINUTE_MS);
  /** When the shown events were fetched (0: not yet). */
  const loadedAt = useRef(0);

  // Back and Forward move between the games the visitor switched through (GameNav pushes them).
  useEffect(() => {
    const onPop = () => setGame(gameFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // A path that names no game (/, an unknown one) is rewritten in place to the game it showed.
  useEffect(() => {
    const path = pathForGame(game);
    if (window.location.pathname !== path) window.history.replaceState(null, "", path + window.location.search + window.location.hash);
    document.title = pageTitle(game);
  }, [game]);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ status: "loading" });
    fetchEvents(controller.signal)
      .then((events) => {
        setLoad({ status: "ready", events });
        loadedAt.current = Date.now();
      })
      .catch((error: Error) => {
        if (error.name !== "AbortError") setLoad({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [attempt]);

  // A tab left open stays current: the clock ticks every minute (finished events drop off,
  // "Today" and "Next event" move on), and the events are fetched again every 15 minutes, or
  // on coming back to a tab older than that. A background refresh that fails keeps what is
  // shown rather than replacing it with an error.
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (document.visibilityState !== "visible" || loadedAt.current === 0 || Date.now() - loadedAt.current < REFRESH_MS) return;
      fetchEvents(controller.signal)
        .then((events) => {
          setLoad((current) => (current.status === "ready" ? { status: "ready", events } : current));
          loadedAt.current = Date.now();
        })
        .catch(() => {
          // Keep showing what is there; the next tick tries again.
        });
    };
    const timer = setInterval(refresh, MINUTE_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return <EventsView load={load} game={game} onGame={setGame} now={now} onRetry={() => setAttempt((n) => n + 1)} />;
}

/** The page for one game and one state of the load; `now` is the moment it is drawn. */
export function EventsView({ load, game, onGame, now, onRetry }: { load: EventsLoad; game: Game; onGame: (game: Game) => void; now: number; onRetry: () => void }) {
  return (
    <Panel nav={<GameNav current={game} onGame={onGame} />} actions={<SiteLinks variant="bar" />} footer={<SiteLinks variant="footer" />} title={panelTitle(game)}>
      <GamePanel key={game} load={load} game={game} now={now} onRetry={onRetry} />
    </Panel>
  );
}

/** One game's page: the loading line, the error and its retry, or the game's region bands. */
function GamePanel({ load, game, now, onRetry }: { load: EventsLoad; game: Game; now: number; onRetry: () => void }) {
  return (
    <>
      {load.status === "loading" && (
        <p className="muted" role="status">
          {/* PLACEHOLDER: wording */}
          Loading events…
        </p>
      )}
      {load.status === "error" && (
        <>
          <div role="alert" className="stack">
            {/* PLACEHOLDER: wording */}
            <p><strong>Events couldn't load.</strong></p>
            <p className="muted small">{load.message}</p>
          </div>
          <div>
            {/* PLACEHOLDER: wording */}
            <button type="button" className="big" onClick={onRetry}>Try again</button>
          </div>
        </>
      )}
      {load.status === "ready" && <EventBands events={load.events} game={game} now={now} />}
    </>
  );
}

/**
 * One game's region pills, busiest first, and the band they pick. The busiest region's band
 * shows when the tab opens (meltysite opens on North America; here the active regions lead).
 * The pick is kept by region, so it stays put if the counts reorder the pills while open.
 */
export function EventBands({ events, game, now }: { events: readonly PublicEvent[]; game: Game; now: number }) {
  const today = localToday(new Date(now));
  const bands = regionBands(events, game, now);
  const [region, setRegion] = useState<RegionId>(bands[0]!.id);
  const band = bands.find((candidate) => candidate.id === region) ?? bands[0]!;
  return (
    <>
      <FilterPills
        label="Regions"
        options={bands.map((option) => ({ id: option.id, name: option.name, count: option.shown.count }))}
        selected={band.id}
        onSelect={(id) => setRegion(id as RegionId)}
      />
      <div className="bands">
        <RegionBand key={band.id} region={band.id} name={band.name} shown={band.shown} game={game} today={today} now={now} />
      </div>
    </>
  );
}

/** One region's band: its dated slots, then its series, or one line saying there is nothing yet. */
export function RegionBand({ region, name, shown, game, today, now }: { region: RegionId; name: string; shown: RegionEvents; game: Game; today: string; now: number }) {
  const slot = (event: PublicEvent | undefined) => (event ? [event] : []);
  return (
    // PLACEHOLDER: wording ("<Region> Events")
    <SectionBand id={`events-${region}`} index={1} name={`${name} Events`} count={shown.count}>
      {shown.count === 0 ? (
        // PLACEHOLDER: wording
        <p className="muted">No events listed for {name} yet.</p>
      ) : (
        <>
          {/* PLACEHOLDER: wording (meltysite's labels, plus Next Online) */}
          <SubGroup label="Next Major" items={slot(shown.nextMajor)}>
            {(event) => <EventCard key={event.id} event={event} titleId={`events-${region}-major`} today={today} />}
          </SubGroup>
          <SubGroup
            label="Next Regional"
            items={slot(shown.nextRegional)}
            footer={
              <ShowMore items={shown.moreRegionals}>
                {(event, at) => <EventCard key={event.id} event={event} titleId={`events-${region}-regional-${at + 1}`} today={today} />}
              </ShowMore>
            }
          >
            {(event) => <EventCard key={event.id} event={event} titleId={`events-${region}-regional`} today={today} />}
          </SubGroup>
          <SubGroup label="Next Online" items={slot(shown.nextOnline)}>
            {(event) => <EventCard key={event.id} event={event} titleId={`events-${region}-online`} today={today} />}
          </SubGroup>
          <SubGroup label="Online Series" items={shown.series}>
            {(event, at) => <SeriesCard key={event.id} event={event} game={game} titleId={`events-${region}-series-${at}`} today={today} now={now} />}
          </SubGroup>
        </>
      )}
    </SectionBand>
  );
}

/** A dated event's card: icon box, date box, name, one clamped line of description, badge and how close it is. */
export function EventCard({ event, titleId, today }: { event: PublicEvent; titleId: string; today: string }) {
  const block = event.start_at ? dateBlock(event.start_at, event.end_at) : undefined;
  return (
    <ItemCard
      media={
        <>
          <EventIcon src={event.icon_url} />
          {block && <DateBlock block={block} />}
        </>
      }
      heading={event.name}
      blurb={event.description}
      badge={eventLabel(event)}
      note={proximityLine(event.start_at, today)}
      titleId={titleId}
      content={(close) => <EventDetails event={event} titleId={titleId} onClose={close} />}
    />
  );
}

/**
 * A series' card: its icon box (the start.gg icon, or the placeholder), its name, and its
 * frequency in italics under the name (so it reads apart from the description), then the
 * description on one clamped line. While its next session for this page's game is still
 * ahead (teatime's current_dates, refreshed weekly), the right column says so plainly:
 * "Next event", the date in the same box majors and regionals use, and how close it is.
 * Otherwise the right column is empty.
 */
export function SeriesCard({ event, game, titleId, today, now }: { event: PublicEvent; game: Game; titleId: string; today: string; now: number }) {
  const next = nextSeriesStart(event, game, now);
  const block = next ? dateBlock(next) : undefined;
  return (
    <ItemCard
      media={<EventIcon src={event.icon_url} />}
      heading={event.name}
      lines={[event.frequency]}
      blurb={event.description}
      aside={block && <NextEvent block={block} soon={proximityLine(next, today)} />}
      className={block ? "series-card has-next" : "series-card"}
      titleId={titleId}
      content={(close) => <EventDetails event={event} game={game} titleId={titleId} onClose={close} />}
    />
  );
}

/**
 * A series card's next session: the label, then the date box and how close it is. On a wide
 * card it is the right column, stacked; on a phone (app.css) it is the card's last row, the
 * label ("Next" only) under the icon and the box with how close it is under the text.
 */
function NextEvent({ block, soon }: { block: DateBlockText; soon?: string }) {
  return (
    <span className="next-event">
      {/* PLACEHOLDER: wording ("Next event"; "Next" on a phone) */}
      <span className="next-label">
        Next<span className="next-label-rest"> event</span>
      </span>
      <span className="next-when">
        <DateBlock block={block} />
        {soon && <span className="item-note">{soon}</span>}
      </span>
    </span>
  );
}

/** The placeholder for an event with no usable icon (copied from meltysite's public/notfound.png). */
const PLACEHOLDER_ICON = "/notfound.png";

/** The icon box: the start.gg icon, or the placeholder when there is none or it fails to load. */
function EventIcon({ src }: { src?: string }) {
  const [broken, setBroken] = useState<string>();
  const usable = src && src !== broken ? src : undefined;
  return (
    <span className="event-box">
      <img src={usable ?? PLACEHOLDER_ICON} alt="" loading="lazy" onError={usable ? () => setBroken(usable) : undefined} />
    </span>
  );
}

function DateBlock({ block }: { block: DateBlockText }) {
  return (
    <span className="event-box date-block">
      <span className="date-month">{block.month}</span>
      <span className="date-day">{block.day}</span>
      {block.through && <span className="date-through">{block.through}</span>}
    </span>
  );
}

/**
 * The banner across the top of a modal: the start.gg tournament's wide header, already checked
 * by cleanImageLink. Decorative (the name is right under it), so no alt text. One that fails
 * to load is left out rather than leaving an empty frame.
 */
function EventBanner({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? null : <img className="modal-banner" src={src} alt="" onError={() => setBroken(true)} />;
}

/** The modal: the banner, if any; game, type and when; the region; a series' organizer; the description; the links. */
export function EventDetails({ event, game, titleId, onClose }: { event: PublicEvent; game?: Game; titleId: string; onClose: () => void }) {
  return (
    <ModalBody titleId={titleId} title={event.name} onClose={onClose} banner={event.banner_url && <EventBanner src={event.banner_url} />}>
      <p className="muted">{whenLine(event, Date.now(), game)}</p>
      <p className="muted small">{REGION_NAMES[event.region]}</p>
      {event.organizer_name && (
        <p>
          {/* PLACEHOLDER: wording */}
          Organized by{" "}
          {event.organizer_discord_id ? <ExternalLink href={organizerProfileUrl(event.organizer_discord_id)}>{event.organizer_name}</ExternalLink> : event.organizer_name}
        </p>
      )}
      {event.description && <p className="event-description">{event.description}</p>}
      {(event.event_url || event.community_url || event.discord) && (
        <div className="event-links">
          {/* PLACEHOLDER: button labels */}
          {event.event_url && <ExternalLink href={event.event_url} className="big fill">Event</ExternalLink>}
          {event.community_url && <ExternalLink href={event.community_url} className="big">Community</ExternalLink>}
          {event.discord && <DiscordButton id={event.id} />}
        </div>
      )}
    </ModalBody>
  );
}

type InviteState = { status: "idle" } | { status: "loading" } | { status: "ready"; url: string } | { status: "error"; message: string };

/**
 * The Discord button: the invite isn't on the page until a visitor asks for it, one event at
 * a time. With a Turnstile site key (production), the visitor passes Cloudflare's check
 * first, usually without seeing anything; a challenge, when Cloudflare wants one, appears
 * in the slot under the buttons. Without one (`npm run dev`), it asks straight away.
 */
export function DiscordButton({ id }: { id: string }) {
  const [state, setState] = useState<InviteState>({ status: "idle" });
  const revealed = useRef<HTMLSpanElement>(null);
  const challenge = useRef<HTMLDivElement>(null);
  const ask = async () => {
    setState({ status: "loading" });
    let token: string | undefined;
    if (TURNSTILE_SITE_KEY && challenge.current) {
      try {
        token = await turnstileToken(challenge.current);
      } catch {
        // PLACEHOLDER: wording
        setState({ status: "error", message: "Couldn't check you're not a bot. Try again." });
        return;
      }
    }
    try {
      setState({ status: "ready", url: await requestInvite(id, token) });
    } catch (error) {
      setState({ status: "error", message: error instanceof InviteError ? error.message : "The invite isn't available right now." });
    }
  };
  // The button is replaced by the link, so focus follows it rather than falling to the page.
  useEffect(() => {
    if (state.status === "ready") revealed.current?.querySelector("a")?.focus();
  }, [state.status]);
  // PLACEHOLDER: wording
  if (state.status === "ready")
    return (
      <span ref={revealed} className="contents">
        <ExternalLink href={state.url} className="big">Open Discord</ExternalLink>
      </span>
    );
  return (
    <>
      <button type="button" className="big" onClick={() => void ask()} disabled={state.status === "loading"} aria-busy={state.status === "loading"}>
        {/* PLACEHOLDER: wording */}
        {state.status === "loading" ? "Getting invite…" : "Discord"}
      </button>
      <div ref={challenge} className="turnstile-slot" />
      {state.status === "error" && (
        <p className="muted small" role="alert">
          {state.message}
        </p>
      )}
    </>
  );
}
