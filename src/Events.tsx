/**
 * The page: meltysite's events page (site/src/pages/Events.tsx), ported. Region pills pick
 * the one region whose band shows; the band holds the region's next major, next regional and
 * next online event as cards and its series as rows, and a slot with no event shows nothing.
 * A card or row opens the event's modal. Added for melty.here: game pills above the regions,
 * the one-off online slot, and Discord invites served on request (DiscordButton).
 */
import { useEffect, useRef, useState } from "react";
import { FilterPills } from "./components/FilterPills.tsx";
import { ItemCard } from "./components/ItemCard.tsx";
import { ItemRow } from "./components/ItemRow.tsx";
import { ModalBody } from "./components/Modal.tsx";
import { ExternalLink, Panel } from "./components/Page.tsx";
import { SectionBand } from "./components/SectionBand.tsx";
import { SubGroup } from "./components/SubGroup.tsx";
import { badge, dateBlock, fetchEvents, gameOptions, localToday, organizerProfileUrl, proximityLine, regionEvents, regionTabs, whenLine, type DateBlock as DateBlockText, type RegionEvents } from "./events.ts";
import { InviteError, requestInvite } from "./invite.ts";
import { GAME_SHORT, REGION_NAMES, type Game, type PublicEvent, type RegionId } from "./shared/events.ts";

export type EventsLoad = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; events: PublicEvent[] };

export function Events() {
  const [load, setLoad] = useState<EventsLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ status: "loading" });
    fetchEvents(controller.signal)
      .then((events) => setLoad({ status: "ready", events }))
      .catch((error: Error) => {
        if (error.name !== "AbortError") setLoad({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [attempt]);

  return <EventsView load={load} now={Date.now()} onRetry={() => setAttempt((n) => n + 1)} />;
}

/** The page for one state of the load; `now` is the moment it is drawn. */
export function EventsView({ load, now, onRetry }: { load: EventsLoad; now: number; onRetry: () => void }) {
  return (
    // PLACEHOLDER: wording
    <Panel title="Melty Blood Events">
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
      {load.status === "ready" && <EventBands events={load.events} now={now} />}
    </Panel>
  );
}

/**
 * The game pills, the region pills, and the band they pick. North America's band shows when
 * the page opens, with every game, as meltysite's page opens on North America.
 */
export function EventBands({ events, now }: { events: readonly PublicEvent[]; now: number }) {
  const today = localToday(new Date(now));
  const [game, setGame] = useState<Game | null>(null);
  const bands = regionTabs().map((tab) => ({ ...tab, shown: regionEvents(events, tab.id, game, now) }));
  const [region, setRegion] = useState<RegionId>(bands[0]!.id);
  const band = bands.find((candidate) => candidate.id === region) ?? bands[0]!;
  return (
    <>
      <div className="filters">
        <FilterPills
          label="Games"
          // PLACEHOLDER: wording
          allLabel="All games"
          options={gameOptions(events, now)}
          selected={game}
          onSelect={(id) => setGame(id as Game | null)}
        />
        <FilterPills
          label="Regions"
          options={bands.map((option) => ({ id: option.id, name: option.name, count: option.shown.count }))}
          selected={band.id}
          onSelect={(id) => setRegion(id as RegionId)}
        />
      </div>
      <div className="bands">
        <RegionBand key={band.id} region={band.id} name={band.name} shown={band.shown} today={today} />
      </div>
    </>
  );
}

/** One region's band: its dated slots, then its series, or one line saying there is nothing yet. */
export function RegionBand({ region, name, shown, today }: { region: RegionId; name: string; shown: RegionEvents; today: string }) {
  const slot = (event: PublicEvent | undefined) => (event ? [event] : []);
  return (
    <SectionBand id={`events-${region}`} index={1} name={name} count={shown.count}>
      {shown.count === 0 ? (
        // PLACEHOLDER: wording
        <p className="muted">No events listed for {name} yet.</p>
      ) : (
        <>
          {/* PLACEHOLDER: wording (meltysite's labels, plus Next Online) */}
          <SubGroup label="Next Major" items={slot(shown.nextMajor)}>
            {(event) => <EventCard key={event.id} event={event} titleId={`events-${region}-major`} today={today} />}
          </SubGroup>
          <SubGroup label="Next Regional" items={slot(shown.nextRegional)}>
            {(event) => <EventCard key={event.id} event={event} titleId={`events-${region}-regional`} today={today} />}
          </SubGroup>
          <SubGroup label="Next Online" items={slot(shown.nextOnline)}>
            {(event) => <EventCard key={event.id} event={event} titleId={`events-${region}-online`} today={today} />}
          </SubGroup>
          <SubGroup label="Online Series" items={shown.series}>
            {(event, at) => <EventRow key={event.id} event={event} titleId={`events-${region}-series-${at}`} />}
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
      badge={badge(event)}
      note={proximityLine(event.start_at, today)}
      titleId={titleId}
      content={(close) => <EventDetails event={event} titleId={titleId} onClose={close} />}
    />
  );
}

/** A series' row: its name, its game, and how often it runs. */
export function EventRow({ event, titleId }: { event: PublicEvent; titleId: string }) {
  return (
    <ItemRow
      heading={event.name}
      badge={GAME_SHORT[event.game]}
      note={event.frequency}
      titleId={titleId}
      content={(close) => <EventDetails event={event} titleId={titleId} onClose={close} />}
    />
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

/** The modal: game, type and when; the region; a series' organizer; the description; the links. */
export function EventDetails({ event, titleId, onClose }: { event: PublicEvent; titleId: string; onClose: () => void }) {
  return (
    <ModalBody titleId={titleId} title={event.name} onClose={onClose}>
      <p className="muted">{whenLine(event)}</p>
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
 * a time. Production puts a Turnstile check in front of the request (not wired yet).
 */
export function DiscordButton({ id }: { id: string }) {
  const [state, setState] = useState<InviteState>({ status: "idle" });
  const revealed = useRef<HTMLSpanElement>(null);
  const ask = () => {
    setState({ status: "loading" });
    requestInvite(id)
      .then((url) => setState({ status: "ready", url }))
      .catch((error: Error) => setState({ status: "error", message: error instanceof InviteError ? error.message : "The invite isn't available right now." }));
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
      <button type="button" className="big" onClick={ask} disabled={state.status === "loading"} aria-busy={state.status === "loading"}>
        {/* PLACEHOLDER: wording */}
        {state.status === "loading" ? "Getting invite…" : "Discord"}
      </button>
      {state.status === "error" && (
        <p className="muted small" role="alert">
          {state.message}
        </p>
      )}
    </>
  );
}
