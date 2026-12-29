import { randomBytes } from "node:crypto";
import type { ButtonSet } from "../gadgets/defaults.js";
import type { Gadget, GadgetKind } from "../gadgets/gadgets.js";
import { moveOf } from "../gadgets/moves.js";
import { cutWhole, unseenCharacters } from "../../unseen.js";

export const stepDos = ["up", "down", "left", "right", "choose", "back", "more", "all", "menu", "buttons", "lb", "rb", "used"] as const;
export type StepDo = (typeof stepDos)[number];
export const stepKeptMs = 2_000;
export const mostSteps = 16;
export const claimMs = 3_000;
export const screenGoneMs = 4_000;
export const mostScreens = 8;
export const screenPattern = /^[a-z0-9]{8,16}$/;
export const itemPattern = /^[a-z0-9-]{1,40}$/;
export const askPattern = /^[0-9a-f]{8,16}$/;
export const litPagePattern = /^[a-z]{1,20}$/;
export const mostLit = 60;
export const drawers = ["menu", "sheet", "buttons"] as const;
export type Drawer = (typeof drawers)[number];

export type ByButtons = Record<string, { press?: string; hold?: string }>;
export type By = { kind: GadgetKind | "touch"; buttons: ByButtons; names?: Record<string, string> };
export type PressedBy = { gadget: Pick<Gadget, "id" | "kind" | "name">; button: string };
export type Step = { n: number; do: StepDo; agoMs: number; name?: string; away?: true };
export type Lit = { words: string } | { page: string };
export type ScreenSays = { step: number | null; hidden: boolean; usedMs: number | null; drawer: Drawer | null; on: string | null; ask: string | null; lit?: Lit; places?: true };
export type ControlsView = { boot: string; n: number; lead: boolean; steps?: Step[]; by?: By | null; ask?: { id: string; can: boolean } };
export type Claimed = PressedBy & { do: StepDo };

type Kept = { n: number; do: StepDo; at: number; from: PressedBy | null; claimed: boolean; name?: string; away?: true };
type Screen = { id: string; openedAt: number; usedAt: number; leftAt: number; polls: number; said: ScreenSays & { step: number } };

export type Controls = {
  polled(id: string, says: ScreenSays, at: number): (at: number) => void;
  lead(at: number): string | null;
  seenLately(at: number, withinMs: number): boolean;
  drawer(at: number): { drawer: Drawer; on: string | null } | null;
  lit(at: number): Lit | null;
  places(at: number): boolean;
  usedAt(at: number): number | null;
  press(what: { do: StepDo; from: PressedBy | null; by?: By; name?: string; away?: true; at: number }): number;
  claim(n: number, screen: string, at: number): Claimed | null;
  view(screen: string, at: number, ask: { id: string; can: boolean } | null): ControlsView;
  count(): number;
};

export type WallControls = { polled(screen: { id: string; says: ScreenSays }, at: number): (at: number) => void; view(id: string, at: number): ControlsView };

export function byOf(kind: By["kind"], buttons: Readonly<Record<string, ButtonSet>>): By {
  const shown: ByButtons = {};
  const names: Record<string, string> = {};
  for (const [button, set] of Object.entries(buttons)) {
    const one = { ...(set.press === undefined ? {} : { press: set.press.move }), ...(set.hold === undefined ? {} : { hold: set.hold.move }) };
    if (Object.keys(one).length > 0) shown[button] = one;
    for (const id of Object.values(one)) names[id] = moveOf(id)?.name ?? "Nothing now";
  }
  return { kind, buttons: shown, names };
}

export function createControls(options: { stir: () => void; boot?: string }): Controls {
  const boot = options.boot ?? randomBytes(4).toString("hex");
  const screens = new Map<string, Screen>();
  let steps: Kept[] = [];
  let count = 0;
  let by: By | null = null;
  let pressedAt = -Infinity;

  const live = (screen: Screen, at: number) => screen.polls > 0 || at - screen.leftAt < screenGoneMs;
  const leading = (at: number): Screen | null => {
    let best: Screen | null = null;
    for (const screen of screens.values()) {
      if (screen.said.hidden || !live(screen, at)) continue;
      if (best === null || Math.max(screen.openedAt, screen.usedAt) >= Math.max(best.openedAt, best.usedAt)) best = screen;
    }
    return best;
  };

  return {
    polled(id, says, at) {
      const said = { ...says, step: says.step === null || says.step > count ? count : says.step };
      let screen = screens.get(id);
      if (screen === undefined) {
        for (const old of [...screens.values()]) if (!live(old, at)) screens.delete(old.id);
        if (screens.size >= mostScreens) screens.delete([...screens.values()].sort((a, b) => Math.max(a.openedAt, a.usedAt) - Math.max(b.openedAt, b.usedAt))[0].id);
        screen = { id, openedAt: at, usedAt: -Infinity, leftAt: at, polls: 0, said };
        screens.set(id, screen);
      }
      const mine = screen;
      mine.said = said;
      if (says.usedMs !== null) mine.usedAt = Math.max(mine.usedAt, at - says.usedMs);
      mine.polls++;
      let over = false;
      return (left) => {
        if (over) return;
        over = true;
        mine.polls--;
        mine.leftAt = left;
      };
    },
    lead: (at) => leading(at)?.id ?? null,
    seenLately: (at, withinMs) => [...screens.values()].some((screen) => screen.polls > 0 || at - screen.leftAt < withinMs),
    drawer(at) {
      const said = leading(at)?.said;
      return said === undefined || said.drawer === null ? null : { drawer: said.drawer, on: said.on };
    },
    lit: (at) => leading(at)?.said.lit ?? null,
    places: (at) => leading(at)?.said.places === true,
    usedAt(at) {
      const last = Math.max(pressedAt, leading(at)?.usedAt ?? -Infinity);
      return last === -Infinity ? null : last;
    },
    press(what) {
      if (what.by !== undefined) by = what.by;
      const n = ++count;
      pressedAt = Math.max(pressedAt, what.at);
      steps = [...steps.filter((one) => what.at - one.at < claimMs), { n, do: what.do, at: what.at, from: what.from, claimed: false, ...(what.name === undefined ? {} : { name: what.name }), ...(what.away === undefined ? {} : { away: what.away }) }].slice(-mostSteps);
      options.stir();
      return n;
    },
    claim(n, screen, at) {
      const step = steps.find((one) => one.n === n);
      if (step === undefined || step.claimed || step.from === null || at - step.at > claimMs || leading(at)?.id !== screen) return null;
      step.claimed = true;
      return { ...step.from, do: step.do };
    },
    view(id, at, ask) {
      const screen = screens.get(id);
      if (screen === undefined || leading(at)?.id !== id) return { boot, n: count, lead: false };
      return {
        boot,
        n: count,
        lead: true,
        steps: steps.filter((one) => one.n > screen.said.step && at - one.at <= stepKeptMs).map((one) => ({ n: one.n, do: one.do, agoMs: Math.max(0, Math.round(at - one.at)), ...(one.name === undefined ? {} : { name: one.name }), ...(one.away === undefined ? {} : { away: one.away }) })),
        by,
        ...(ask === null ? {} : { ask }),
      };
    },
    count: () => count,
  };
}

export const screenShape = { error: "A screen names itself with screen, 8 to 16 of a to z and 0 to 9, and may send step, hidden, used, drawer, on, ask, places and lit or litpage with it" };

function readLit(words: unknown, page: unknown): Lit | null | "wrong" {
  if (page !== undefined) return words === undefined && typeof page === "string" && litPagePattern.test(page) ? { page } : "wrong";
  if (words === undefined) return null;
  if (typeof words !== "string" || words.length > mostLit * 4) return "wrong";
  const tidy = cutWhole(words.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), mostLit);
  return tidy === "" ? null : { words: tidy };
}

export function readScreen(query: Readonly<Record<string, unknown>>): { id: string; says: ScreenSays } | null | "wrong" {
  const names = ["screen", "step", "hidden", "used", "drawer", "on", "ask", "lit", "litpage", "places"];
  if (names.every((name) => query[name] === undefined)) return null;
  const { screen, step, hidden, used, drawer, on, ask, places } = query;
  const lit = readLit(query.lit, query.litpage);
  const whole = (value: unknown) => value === undefined || (typeof value === "string" && /^\d{1,12}$/.test(value));
  if (typeof screen !== "string" || !screenPattern.test(screen) || !whole(step) || !whole(used)) return "wrong";
  if ((hidden !== undefined && hidden !== "yes") || (places !== undefined && places !== "yes")) return "wrong";
  const open = drawer === undefined ? null : drawers.find((one) => one === drawer);
  if (open === undefined || (on !== undefined && (typeof on !== "string" || !itemPattern.test(on))) || (ask !== undefined && (typeof ask !== "string" || !askPattern.test(ask))) || lit === "wrong") return "wrong";
  return { id: screen, says: { step: step === undefined ? null : Number(step), hidden: hidden === "yes", usedMs: used === undefined ? null : Number(used), drawer: open, on: on === undefined ? null : (on as string), ask: ask === undefined ? null : (ask as string), ...(lit === null ? {} : { lit }), ...(places === undefined ? {} : { places: true as const }) } };
}
