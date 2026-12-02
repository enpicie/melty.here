/**
 * The nav both pages filter with (meltysite's docs/events-resources-design.md, section 3): one pill per
 * option carrying its count, after an `All …` pill when the page gives one an `allLabel`. An
 * option with no items is dimmed and still selectable, so it is never a wasted click.
 *
 * This is deliberately not a tab set: selecting a pill filters the one scroll instead of
 * swapping panels, and the page's regions all stay in the document. So it is a single-select
 * group — role="radiogroup", each pill role="radio" with aria-checked, the arrow keys and
 * Home/End moving (and selecting) within it, and one tab stop for the whole group. The real
 * tabs are RegionTabs.tsx, which the home page's Discord modal still uses.
 */
import { useEffect, useRef, type KeyboardEvent } from "react";

export interface FilterOption {
  /** What `onSelect` hands back; `null` is the `All …` pill. */
  id: string;
  name: string;
  count: number;
}

/**
 * Which pill a key moves to, from the one at `at` of `last` + 1: the arrows step and wrap
 * both ways, Home and End go to the ends, and every other key is left to the browser
 * (undefined). A radio group selects as it moves, so this is the selection too.
 */
export function pillAfterKey(key: string, at: number, last: number): number | undefined {
  const forward = at === last ? 0 : at + 1;
  const back = at === 0 ? last : at - 1;
  const moves: Record<string, number> = { ArrowRight: forward, ArrowDown: forward, ArrowLeft: back, ArrowUp: back, Home: 0, End: last };
  // Own properties only, so a key named like one of Object's own ("constructor", "toString")
  // is a key we don't handle rather than whatever it inherits.
  return Object.hasOwn(moves, key) ? moves[key] : undefined;
}

/**
 * Which edges of the strip have pills past them, as the `data-more` value views.css fades out:
 * `"start"`, `"end"`, `"start end"`, or nothing at all where the strip is not scrolled or does
 * not scroll. A phone shows the strip as one row that scrolls sideways and gives it no
 * scrollbar, so without this it hides up to two thirds of itself and says nothing about it;
 * the fade has to be driven from the real scroll position rather than painted on, or it would
 * claim there is more past an edge the visitor has already reached.
 *
 * A pixel of slack at each end, because a strip's widths are fractional: an unscrolled strip
 * can report a scrollWidth half a pixel over its clientWidth with nothing hidden at all.
 */
export function pillOverflow(scrollLeft: number, scrollWidth: number, clientWidth: number): string | undefined {
  const start = scrollLeft > 1;
  const end = scrollLeft + clientWidth < scrollWidth - 1;
  if (start && end) return "start end";
  if (start) return "start";
  if (end) return "end";
  return undefined;
}

/**
 * With an `allLabel`, the `All …` pill comes first and `null` selects it. Without one there is
 * no All pill, and a selection is always one of the options.
 */
export function FilterPills({
  label,
  allLabel,
  options,
  selected,
  onSelect,
}: {
  label: string;
  allLabel?: string;
  options: readonly FilterOption[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const strip = useRef<HTMLDivElement | null>(null);
  const hasAll = allLabel !== undefined;
  const optionIds = options.map((option) => option.id);
  const ids: readonly (string | null)[] = hasAll ? [null, ...optionIds] : optionIds;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // An id that isn't one of the pills (a region that stopped existing, say) reads as the
  // first pill: All where there is one, else the first option.
  const at = Math.max(0, ids.indexOf(selected));

  const select = (index: number) => {
    onSelect(ids[index] ?? null);
    buttons.current[index]?.focus();
  };
  // The fade marking that the strip continues, kept in step with the strip itself. It is
  // written straight onto the element rather than held as state: it is a fact about where the
  // strip is scrolled to, it changes on every frame of a scroll, and nothing else on the page
  // reads it, so re-rendering the group for it would buy nothing. Both the strip's own width
  // and its pills' widths move it — the window resizing, and a font arriving late.
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    const mark = () => {
      const more = pillOverflow(element.scrollLeft, element.scrollWidth, element.clientWidth);
      if (more === undefined) element.removeAttribute("data-more");
      else element.setAttribute("data-more", more);
    };
    mark();
    element.addEventListener("scroll", mark, { passive: true });
    const sizes = new ResizeObserver(mark);
    sizes.observe(element);
    for (const pill of element.children) sizes.observe(pill);
    return () => {
      element.removeEventListener("scroll", mark);
      sizes.disconnect();
    };
  }, [allLabel, options]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = pillAfterKey(event.key, at, ids.length - 1);
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };

  return (
    <div className="pills" role="radiogroup" aria-label={label} onKeyDown={onKeyDown} ref={strip}>
      {ids.map((id, index) => {
        const option = hasAll ? (index === 0 ? undefined : options[index - 1]) : options[index];
        return (
          <button
            key={id ?? "all"}
            type="button"
            role="radio"
            className={option?.count === 0 ? "pill empty" : "pill"}
            aria-checked={index === at}
            tabIndex={index === at ? 0 : -1}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            onClick={() => select(index)}
          >
            {option ? option.name : allLabel}
            {option && <span className="pill-count">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
