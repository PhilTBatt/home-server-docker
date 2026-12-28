import { render } from "preact";
import type { LookBody, LookPage, LookTab, LookWords } from "../wall-look-pen.js";
import { lookColours } from "../wall-look-pen.js";
import { barTabs, barWide, fit, noteLong, panelSizes, sameFrame, type LookNote } from "../wall-look.js";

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
};

export type FrameActs = { tab: (id: string) => void; more: () => void };

export const tellMore = "Tell me more";
export const thatllDo = "That’ll do";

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
  const button = steps && !view.bare;
  const sizes = panelSizes(words, rows, { steps, button });
  return (
    <section class={sizes.tight ? "lk-panel lk-tight" : "lk-panel"} aria-live="polite" style={{ "--lk-tint": lookColours[view.body.tone] ?? lookColours.soft }}>
      <div class="lk-words" key={view.wordsKey}>
        <span class="lk-kick">{words.kick}</span>
        <span class="lk-big" style={{ fontSize: `${sizes.big}px` }}>
          {words.big}
        </span>
        {words.sub === "" ? null : (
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

export function Frame({ view, acts }: { view: FrameView; acts: FrameActs }) {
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
