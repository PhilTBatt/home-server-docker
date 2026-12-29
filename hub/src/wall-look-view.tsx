import { render } from "preact";
import type { LookBody, LookPage, LookTab, LookWords } from "../wall-look-pen.js";
import { lookColours } from "../wall-look-pen.js";
import { barTabs, barWide, fit, noteLong, panelSizes, sameFrame, type LookNote } from "../wall-look.js";
import { boxSizes, gap, tile, type PlacesView } from "../wall-look-seats.js";

export type FrameView = {
  page: LookPage;
  tab: LookTab;
  body: LookBody;
  clock: string;
  more: boolean;
  flip: boolean;
  notes: LookNote[];
  caption: { text: string; colour: string; hint?: string | null; asks?: boolean } | null;
  moves: boolean;
  dim: boolean;
  bare: boolean;
  wordsKey: string;
  picked: LookWords | null;
  places?: PlacesView | null;
};

export type FrameActs = { tab: (id: string) => void; more: () => void; open?: (id: string) => void; mail?: () => void };

export const tellMore = "Tell me more";
export const thatllDo = "That’ll do";
export const aboutThis = "More about this";

function moreWords(view: FrameView): string | null {
  if (view.body.flip !== undefined) return view.flip ? view.body.flip.off : view.body.flip.on;
  if (view.body.rows.length === 0) return null;
  return view.more ? thatllDo : tellMore;
}

function More({ view, acts }: { view: FrameView; acts: FrameActs }) {
  const words = moreWords(view);
  return words === null ? null : (
    <button type="button" class="lk-more" data-lk="more" onClick={acts.more}>
      {words}
    </button>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <div class="lk-rows">
      {rows.map(([name, value]) => (
        <div class="lk-row" key={name}>
          <span class="lk-row-name">{name}</span>
          <span class="lk-row-value">{value}</span>
        </div>
      ))}
    </div>
  );
}

function Panel({ view, acts, steps }: { view: FrameView; acts: FrameActs; steps: boolean }) {
  const flipped = view.flip && view.body.flip !== undefined;
  const words = view.picked ?? (flipped && view.body.flip !== undefined ? view.body.flip.words : view.body);
  const rows = (view.more || view.bare || flipped) && words.rows.length > 0 ? words.rows : null;
  const places = view.places ?? null;
  const button = steps && !view.bare && places === null;
  const sizes = places === null ? panelSizes(words, rows, { steps, button }) : boxSizes(words, rows);
  return (
    <section class={sizes.tight ? "lk-panel lk-tight" : "lk-panel"} aria-live="polite" style={{ "--lk-tint": places?.tint ?? lookColours[view.body.tone] ?? lookColours.soft }}>
      <div class="lk-words" key={view.wordsKey}>
        <span class="lk-kick">{words.kick}</span>
        <span class="lk-big" style={{ fontSize: `${sizes.big}px` }}>
          {words.big}
        </span>
        {words.sub === "" || (places !== null && rows !== null) ? null : (
          <span class="lk-sub" style={{ fontSize: `${sizes.sub}px` }}>
            {words.sub}
          </span>
        )}
      </div>
      {rows === null ? null : <Rows rows={rows} />}
      {button ? <More view={view} acts={acts} /> : null}
    </section>
  );
}

function Tabs({ view, acts, tabs }: { view: FrameView; acts: FrameActs; tabs: LookTab[] }) {
  const now = view.tab.of ?? view.tab.id;
  const letters = tabs.reduce((sum, tab) => sum + tab.name.length, 0);
  const names = ["lk-bar", view.page.bar === "toggle" ? "lk-toggle" : "", tabs.length > 5 || letters > 46 ? "lk-many" : ""].filter((name) => name !== "").join(" ");
  return (
    <nav class={names}>
      {(tabs.length < 2 ? [] : tabs).map((tab) => (
        <button type="button" key={tab.id} data-lk={`tab:${tab.id}`} class={tab.id === now ? "lk-tab lk-now" : "lk-tab"} aria-current={tab.id === now ? "page" : undefined} onClick={() => acts.tab(tab.id)}>
          {tab.name}
        </button>
      ))}
      <More view={view} acts={acts} />
    </nav>
  );
}

function Steps({ view, acts, tabs }: { view: FrameView; acts: FrameActs; tabs: LookTab[] }) {
  const now = Math.max(0, tabs.findIndex((tab) => tab.id === (view.tab.of ?? view.tab.id)));
  const places = fit(tabs.length, now, barWide);
  return (
    <nav class="lk-track">
      <div class="lk-line">
        <div class="lk-done" style={{ width: `${places[now]?.x ?? 0}px` }}></div>
      </div>
      {tabs.map((tab, i) => {
        const place = places[i];
        const timed = tab.chip !== undefined && tab.chip.length > 2 && place.num;
        return (
          <button type="button" key={tab.id} data-lk={`tab:${tab.id}`} aria-label={tab.name} aria-current={i === now ? "step" : undefined} class={["lk-step", i <= now ? "lk-reached" : "", i === now ? "lk-now" : ""].join(" ").trim()} style={{ left: `${place.x - place.w / 2}px`, width: `${place.w}px` }} onClick={() => acts.tab(tab.id)}>
            <span class={timed ? "lk-chip lk-timed" : "lk-chip"} style={{ top: `${32 - place.chip / 2}px`, height: `${place.chip}px`, ...(timed ? {} : { width: `${place.chip}px` }), borderRadius: `${Math.round(place.chip * 0.28)}px`, fontSize: `${Math.round(place.chip * 0.54)}px` }}>
              {place.num ? (tab.chip ?? String(i + 1)) : ""}
            </span>
            {place.label === 0 ? null : (
              <span class="lk-step-name" style={{ width: `${place.w - 14}px`, fontSize: `${place.label}px` }}>
                {tab.name}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

function Caption({ text, colour, hint, asks }: { text: string; colour: string; hint?: string | null; asks?: boolean }) {
  return (
    <div class={asks === true ? "lk-caption lk-asks" : "lk-caption"} style={{ "--lk-voice": colour }}>
      <span class="lk-caption-bars" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i}></span>
        ))}
      </span>
      <span class="lk-caption-text">
        {text}
        {hint === undefined || hint === null ? null : <span class={text === "" ? "lk-caption-say" : "lk-caption-say lk-after"}>{hint}</span>}
      </span>
    </div>
  );
}

function About({ view, acts }: { view: FrameView; acts: FrameActs }) {
  const words = moreWords(view);
  const on = view.more || (view.flip && view.body.flip !== undefined);
  return words === null ? null : (
    <button type="button" class={on ? "lk-about lk-lit" : "lk-about"} data-lk="more" aria-pressed={on} aria-label={view.body.flip === undefined ? aboutThis : words} onClick={acts.more}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle class="lk-about-ring" cx="24" cy="24" r="18.5" />
        <circle class="lk-about-dot" cx="24" cy="15.6" r="2.7" />
        <path class="lk-about-stem" d="M24 22.4V33.4" />
      </svg>
    </button>
  );
}

const teeth = Array.from({ length: 8 }, (_, i) => {
  const turn = (i * Math.PI) / 4;
  const at = (far: number) => `${(20 + far * Math.cos(turn)).toFixed(1)} ${(20 + far * Math.sin(turn)).toFixed(1)}`;
  return `M${at(11)}L${at(16.5)}`;
}).join("");

function Cog() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="10.5" fill="none" stroke="currentColor" stroke-width="3.4" />
      <circle cx="20" cy="20" r="3.4" fill="currentColor" />
      <path d={teeth} stroke="currentColor" stroke-width="5.4" stroke-linecap="round" />
    </svg>
  );
}

function Pill({ seat }: { seat: { left: number; wide: number } | undefined }) {
  return seat === undefined ? null : (
    <span class="lk-pill" style={{ transform: `translateX(${seat.left}px)`, width: `${seat.wide}px` }}>
      <span></span>
    </span>
  );
}

function Places({ places, acts }: { places: PlacesView; acts: FrameActs }) {
  const seat = places.seats.find((one) => one.id === places.at);
  return (
    <nav class="lk-rail lk-places" aria-label="Places" style={{ width: `${places.room}px`, fontSize: `${places.size}px` }}>
      <span class="lk-rail-back"></span>
      <Pill seat={seat} />
      {places.seats.map((one) => (
        <button type="button" key={one.id} data-lk={one.key} class={["lk-seat", one === seat ? "lk-now" : "", one.bad ? "lk-bad" : ""].filter((name) => name !== "").join(" ")} aria-label={one.bad ? `${one.name}, something’s wrong` : one.name} aria-current={one === seat ? "true" : undefined} style={{ left: `${one.left}px`, width: `${one.wide}px`, "--u": one.bad ? lookColours.bad : one.colour }} onClick={() => acts.open?.(one.id)}>
          <span>{one.cog ? <Cog /> : one.says}</span>
        </button>
      ))}
    </nav>
  );
}

function Low({ places, acts }: { places: PlacesView; acts: FrameActs }) {
  return (
    <nav class={places.steps ? "lk-rail lk-low lk-stepped" : "lk-rail lk-low"} aria-label="On this page" style={{ fontSize: `${places.lowSize}px` }}>
      <Pill seat={places.low.find((one) => one.now)} />
      {places.low.map((one) => (
        <button type="button" key={one.key} data-lk={one.key} class={["lk-seat", one.now ? "lk-now" : "", one.done ? "lk-done-step" : ""].filter((name) => name !== "").join(" ")} aria-label={one.name} aria-current={one.now ? (places.steps ? "step" : "page") : undefined} style={{ left: `${one.left}px`, width: `${one.wide}px` }} onClick={() => (one.key.startsWith("tab:") ? acts.tab(one.id) : acts.open?.(one.id))}>
          <span>{one.says}</span>
        </button>
      ))}
    </nav>
  );
}

function Tiles({ places, acts }: { places: PlacesView; acts: FrameActs }) {
  return (
    <nav class="lk-tiles" aria-label={places.home ? "Going on now" : "Pages here"}>
      {places.tiles.map((one, i) => (
        <button type="button" key={one.key} data-lk={`page:${one.key}`} class={["lk-tile", one.here ? "lk-here" : "", one.out ? "lk-out" : "", one.bad ? "lk-bad" : ""].filter((name) => name !== "").join(" ")} aria-current={one.here ? "page" : undefined} aria-label={one.says === "" ? one.name : `${one.name}, ${one.says}`} style={{ left: `${(i % 2) * (tile.wide + gap)}px`, top: `${Math.floor(i / 2) * (tile.high + gap)}px`, "--c": one.colour }} onClick={() => acts.open?.(one.key)}>
          {one.out ? <i class="lk-corner"></i> : null}
          <canvas aria-hidden="true" data-thumb={one.key} data-lives={one.here ? "yes" : undefined}></canvas>
          <span class="lk-tile-name">{one.name}</span>
          <span class="lk-tile-says">{one.says}</span>
        </button>
      ))}
    </nav>
  );
}

function Mail({ places, acts }: { places: PlacesView; acts: FrameActs }) {
  const { count, bad, left, wide } = places.mail;
  return (
    <button type="button" data-lk="mail" class={["lk-mail", count === 0 ? "lk-none" : "", bad ? "lk-bad" : ""].filter((name) => name !== "").join(" ")} aria-label={count === 0 ? "Inbox and quick things, all clear" : `Inbox and quick things, ${count} ${count === 1 ? "needs" : "need"} you`} style={{ left: `${left}px`, width: `${wide}px` }} onClick={acts.mail}>
      <canvas aria-hidden="true" data-thumb="inbox" data-small="yes"></canvas>
      <span>{count}</span>
    </button>
  );
}

function PlacedFrame({ view, acts, places }: { view: FrameView; acts: FrameActs; places: PlacesView }) {
  return (
    <div class={["lk", "lk-frame", "lk-placed", view.moves ? "lk-moves" : "", view.dim ? "lk-dim" : ""].filter((name) => name !== "").join(" ")} style={{ "--p": places.colour }}>
      <div class="lk-fade"></div>
      <h2 class="lk-heard">{view.page.title}</h2>
      <Places places={places} acts={acts} />
      <Mail places={places} acts={acts} />
      <span class="lk-clock">{view.clock}</span>
      <div class="lk-side">
        <Panel view={view} acts={acts} steps={false} />
        <About view={view} acts={acts} />
      </div>
      <Tiles places={places} acts={acts} />
      {places.low.length === 0 ? null : <Low places={places} acts={acts} />}
      {view.caption === null ? null : <Caption text={view.caption.text} colour={view.caption.colour} hint={view.caption.hint} asks={view.caption.asks} />}
      {view.body.credit === undefined ? null : <span class="lk-credit">{view.body.credit}</span>}
    </div>
  );
}

export function Frame({ view, acts }: { view: FrameView; acts: FrameActs }) {
  if (view.places) return <PlacedFrame view={view} acts={acts} places={view.places} />;
  const tabs = barTabs(view.page);
  const steps = view.page.bar === "steps";
  return (
    <div class={["lk", "lk-frame", view.moves ? "lk-moves" : "", view.dim ? "lk-dim" : "", steps ? "lk-steps" : "", view.caption === null ? "lk-wide" : ""].filter((name) => name !== "").join(" ")}>
      <h2 class="lk-title">{view.page.title}</h2>
      <p class="lk-under">{view.page.under}</p>
      <span class="lk-clock">{view.clock}</span>
      <div class="lk-side">
        {view.body.kick === "" && view.body.big === "" ? null : <Panel view={view} acts={acts} steps={steps} />}
        {view.notes.map((note, i) => (
          <div class={note.what.length > noteLong ? "lk-note lk-note-long" : "lk-note"} key={i} style={{ "--lk-tint": lookColours[note.tone] }}>
            <span class="lk-note-what">{note.what}</span>
            <span class="lk-note-since">{note.since}</span>
          </div>
        ))}
      </div>
      {view.caption === null ? null : <Caption text={view.caption.text} colour={view.caption.colour} hint={view.caption.hint} asks={view.caption.asks} />}
      {view.bare || (steps && tabs.length < 2) ? null : steps ? <Steps view={view} acts={acts} tabs={tabs} /> : <Tabs view={view} acts={acts} tabs={tabs} />}
      {view.body.credit === undefined ? null : <span class="lk-credit">{view.body.credit}</span>}
    </div>
  );
}

const up = new WeakMap<HTMLElement, { view: FrameView; acts: FrameActs }>();

export function drawFrame(holder: HTMLElement, view: FrameView, acts: FrameActs): void {
  const was = up.get(holder);
  if (was?.acts.tab === acts.tab && was.acts.more === acts.more && sameFrame(was.view, view)) return;
  up.set(holder, { view, acts });
  render(<Frame view={view} acts={acts} />, holder);
}

export function forgetFrame(holder: HTMLElement): void {
  up.delete(holder);
  render(null, holder);
}
