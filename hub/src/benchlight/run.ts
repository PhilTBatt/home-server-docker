import type { Found } from "../benchcam/board-find.js";
import { flatColumns, flatTall, unitOf, type Spot } from "../benchcam/flat.js";
import { spotOf, straightened } from "../benchcam/lattice.js";
import { backwards, planeFrom, through, type Pair } from "../benchcam/plane.js";
import { fitMost, gapOf } from "./fit.js";
import { dotOnBoard, holeDot, lightSettings, onBoard, onScreen, share, unitAt, type Bench, type BoardLight } from "./light.js";
import { newLight, type Seen } from "./spot.js";
import type { Picture, Screen, Show, Why } from "./types.js";

export type { Bench, BoardLight } from "./light.js";
export type { Why } from "./types.js";
export type Deps = { show: (show: Show) => Promise<boolean>; picture: () => Promise<Picture | null>; tell: (done: number, of: number) => void; wanted: () => boolean };
export type Failed = { ok: false; why: Why };

export const runSettings = { first: { across: 5, down: 4 }, finer: { across: 9, down: 6 }, edge: 0.1, step: 0.28, enough: 10, least: 6, corners: 3, benchWithin: 0.015, boardWithin: 0.45, share: 0.6 } as const;

type Dot = Extract<Show, { kind: "dot" }>;
type Aim = { show: Dot; at: Spot };
type Landed = { at: Spot; seen: Seen };

const stopped: Failed = { ok: false, why: "stopped" };

function gridOf(screen: Screen, across: number, down: number): Spot[] {
  const { edge } = runSettings;
  const place = (index: number, of: number): number => edge + ((1 - 2 * edge) * index) / (of - 1);
  return Array.from({ length: across * down }, (_, index) => ({ x: place(index % across, across) * screen.width, y: place(Math.floor(index / across), down) * screen.height }));
}

const benchAim = (screen: Screen, at: Spot): Aim => ({ at, show: { kind: "dot", ...share(screen, at), r: lightSettings.benchDot } });

async function shine(deps: Deps, aims: readonly Aim[], done: number, of: number): Promise<{ landed: Landed[]; width: number; height: number } | null> {
  if (!deps.wanted() || !(await deps.show({ kind: "dark" }))) return null;
  let before = await deps.picture();
  if (before === null) return null;
  const { width, height } = before;
  const landed: Landed[] = [];
  for (const [index, aim] of aims.entries()) {
    if (!deps.wanted() || !(await deps.show(aim.show))) return null;
    const after = await deps.picture();
    if (after === null || after.width !== width || after.height !== height) return null;
    const seen = newLight(before, after);
    if (seen !== null) landed.push({ at: aim.at, seen });
    before = after;
    deps.tell(done + index + 1, of);
  }
  return { landed, width, height };
}

function around(landed: readonly Landed[], picture: { width: number; height: number }, reach: number): Spot[] {
  const away = ({ seen }: Landed): number => Math.hypot(seen.x - picture.width / 2, seen.y - picture.height / 2);
  const nearest = [...landed].sort((left, right) => away(left) - away(right))[0] as Landed;
  const step = Math.max(reach * 2, (picture.height * runSettings.step * 2 * reach) / nearest.seen.wide);
  return [-1, 0, 1].flatMap((x) => [-1, 0, 1].filter((y) => x !== 0 || y !== 0).map((y) => ({ x: nearest.at.x + x * step, y: nearest.at.y + y * step })));
}

const benchPairs = (landed: readonly Landed[]): Pair[] => landed.map(({ at, seen }) => ({ from: { x: seen.x, y: seen.y }, to: at }));

export async function lineUpBench(deps: Deps, screen: Screen): Promise<{ ok: true; bench: Bench } | Failed> {
  const { first, finer, enough, least, benchWithin, share: most } = runSettings;
  const within = benchWithin * screen.height;
  const start = gridOf(screen, first.across, first.down).map((at) => benchAim(screen, at));
  const one = await shine(deps, start, 0, start.length);
  if (one === null) return stopped;
  let landed = one.landed;
  if (landed.length === 0) {
    const more = gridOf(screen, finer.across, finer.down).map((at) => benchAim(screen, at));
    const two = await shine(deps, more, start.length, start.length + more.length);
    if (two === null) return stopped;
    landed = two.landed;
  }
  if (landed.length === 0) return { ok: false, why: "unseen" };
  const reach = screen.height * lightSettings.benchDot;
  const add = async (spots: readonly Spot[]): Promise<boolean> => {
    const more = spots.filter((at) => onScreen(screen, at, reach)).map((at) => benchAim(screen, at));
    const next = await shine(deps, more, 0, more.length);
    if (next !== null) landed = [...landed, ...next.landed];
    return next !== null;
  };
  if (landed.length < enough && !(await add(around(landed, one, reach)))) return stopped;
  if (landed.length < 4) return { ok: false, why: "few" };
  if (landed.length < enough + 2) {
    const rough = fitMost(benchPairs(landed), within, 4, most);
    if (rough === null) return { ok: false, why: landed.length < least ? "few" : "uneven" };
    if (!(await add([0.12, 0.5, 0.88].flatMap((x) => [0.15, 0.5, 0.85].map((y) => through(rough.h, x * one.width, y * one.height)))))) return stopped;
  }
  if (landed.length < least) return { ok: false, why: "few" };
  const fit = fitMost(benchPairs(landed), within, least, most);
  if (fit === null) return { ok: false, why: "uneven" };
  const last = await shine(deps, [benchAim(screen, (fit.used[0] as Pair).to)], 0, 1);
  if (last === null) return stopped;
  if (!benchPairs(last.landed).some((pair) => gapOf(fit.h, pair) <= within)) return { ok: false, why: "uneven" };
  return { ok: true, bench: { h: fit.h, off: fit.off, used: fit.used.length } };
}

function boardUnits(found: Found, odd: number): Spot[] {
  const right = flatColumns[found.board] - 1;
  const rows = [2, 5.5, 11.5, 15];
  return [0.05, 0.28, 0.5, 0.72, 0.95].flatMap((x, column) => rows.filter((_, row) => (row + column) % 2 === odd).map((y) => ({ x: x * right, y })));
}

function cornerUnits(found: Found): Spot[] {
  const right = flatColumns[found.board] - 1;
  return [[0.04, 1], [0.96, 1], [0.96, 16], [0.04, 16]].map(([x, y]) => ({ x: (x as number) * right, y: y as number }));
}

function boardFit(found: Found, landed: readonly Landed[], least: number): Omit<BoardLight, "bend"> | null {
  const pairs = landed.map(({ at, seen }) => ({ from: at, to: unitAt(found, seen) })).filter((pair) => onBoard(found, pair.to));
  const fit = fitMost(pairs, runSettings.boardWithin, least, runSettings.share);
  if (fit === null) return null;
  const right = flatColumns[found.board] - 1;
  const back = backwards(fit.h);
  const h = planeFrom([0, 0.5, 1].flatMap((x) => [0, 0.5, 1].map((y) => ({ from: straightened(found.lens, spotOf(found.lens, x * right, y * flatTall)), to: through(back, x * right, y * flatTall) }))));
  return h === null ? null : { h, off: fit.off, used: fit.used.length };
}

export async function lineUpBoard(deps: Deps, screen: Screen, bench: Bench, found: Found): Promise<{ ok: true; light: BoardLight } | Failed> {
  const { least } = runSettings;
  const { k, x, y } = found.lens;
  const bend = { k, x, y };
  const straight = { k: 0, x, y };
  const aimsFor = (by: Pick<BoardLight, "h" | "bend">, odd: number): Aim[] => boardUnits(found, odd).flatMap((unit) => {
    const show = dotOnBoard(by, screen, found, unit);
    return show === null || show.kind !== "dot" ? [] : [{ show, at: { x: show.x * screen.width, y: show.y * screen.height } }];
  });
  const start = aimsFor({ h: bench.h, bend: straight }, 0);
  if (start.length < 4) return { ok: false, why: "off-board" };
  const one = await shine(deps, start, 0, start.length * 2);
  if (one === null) return stopped;
  if (one.landed.length === 0) return { ok: false, why: "unseen" };
  const rough = boardFit(found, one.landed, 4);
  const again = aimsFor(rough === null ? { h: bench.h, bend: straight } : { h: rough.h, bend }, 1);
  const two = await shine(deps, again, start.length, start.length + again.length);
  if (two === null) return stopped;
  const landed = [...one.landed, ...two.landed];
  const light = boardFit(found, landed, least);
  if (light === null) return { ok: false, why: landed.length < least ? "few" : "uneven" };
  let good = 0;
  for (const [index, unit] of cornerUnits(found).entries()) {
    const show = dotOnBoard({ ...light, bend }, screen, found, unit);
    if (show === null || show.kind !== "dot") continue;
    const last = await shine(deps, [{ at: unit, show }], index, 4);
    if (last === null) return stopped;
    const [landed] = last.landed;
    if (landed === undefined) continue;
    const at = unitAt(found, landed.seen);
    if (Math.hypot(at.x - unit.x, at.y - unit.y) > runSettings.boardWithin) return { ok: false, why: "uneven" };
    good += 1;
  }
  return good >= runSettings.corners ? { ok: true, light: { ...light, bend } } : { ok: false, why: "off-board" };
}

export async function checkHole(deps: Deps, screen: Screen, light: BoardLight, found: Found, hole: string): Promise<{ ok: true; off: number } | Failed> {
  const show = holeDot(light, screen, found, hole);
  const unit = unitOf(hole, found.rails);
  if (show === null || show.kind !== "dot" || unit === null) return { ok: false, why: "off-board" };
  const done = await shine(deps, [{ show, at: unit }], 0, 1);
  if (done === null) return stopped;
  const [seen] = done.landed;
  if (seen === undefined) return { ok: false, why: "not-lit" };
  const at = unitAt(found, seen.seen);
  return { ok: true, off: Math.hypot(at.x - unit.x, at.y - unit.y) };
}
