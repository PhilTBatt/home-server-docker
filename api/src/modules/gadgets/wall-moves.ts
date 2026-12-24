import type { Move } from "../wall/moves.js";
import type { PageBy } from "../wall/pages.js";
import type { WallDoes } from "../wall/routes.js";
import type { RunDone, Runner } from "./moves.js";

export const wallBy: PageBy = "wand";
export const wallNotUp = "The wall isn't on";
const sideMoves: Readonly<Record<string, Move>> = { "next-page": "next", "previous-page": "previous", up: "up", close: "close" };
const tabMoves: Readonly<Record<string, { tab: Move; page: Move }>> = { "next-tab": { tab: "nexttab", page: "next" }, "previous-tab": { tab: "previoustab", page: "previous" } };

export function doneOf(name: string, answer: { code: number; body: object }, guest: boolean): RunDone {
  const body = answer.body as Record<string, unknown>;
  if (answer.code >= 200 && answer.code < 300) return { ok: true, said: typeof body.title === "string" ? `${name}: ${body.title}` : name };
  const said = typeof body.error === "string" ? body.error : `${name} didn't work`;
  if (answer.code === 423) return { ok: false, why: "locked", said };
  if (answer.code === 403 || (answer.code === 409 && guest && /guest/.test(said))) return { ok: false, why: "guest", said };
  if (answer.code === 404 && /switched off|are off|is off/.test(said)) return { ok: false, why: "switched off", said };
  if (answer.code === 404 || answer.code === 409) return { ok: false, why: "nothing there", said };
  return { ok: false, why: "failed", said };
}

export function wallRunner(wall: () => WallDoes | undefined, options: { tabs: () => boolean; guest: () => boolean }): Runner {
  return async (ask) => {
    const does = wall();
    if (does === undefined) return { ok: false, why: "switched off", said: wallNotUp };
    const name = ask.move.name;
    const guest = options.guest();
    if (ask.move.id in sideMoves) return doneOf(name, await does.move(sideMoves[ask.move.id], wallBy), guest);
    if (ask.move.id in tabMoves) {
      const ways = tabMoves[ask.move.id];
      if (options.tabs()) {
        const tabbed = await does.move(ways.tab, wallBy);
        if (tabbed.code === 200) return doneOf(ways.tab === "nexttab" ? "Next tab" : "Previous tab", tabbed, guest);
      }
      return doneOf(ways.page === "next" ? "Next page" : "Previous page", await does.move(ways.page, wallBy), guest);
    }
    if (ask.move.id === "home") return doneOf(name, await does.home(wallBy), guest);
    if (ask.move.id === "open-page") return doneOf("Opened", await does.open({ page: ask.with, by: wallBy }), guest);
    return { ok: false, why: "nothing there", said: `${name} isn't here yet` };
  };
}
