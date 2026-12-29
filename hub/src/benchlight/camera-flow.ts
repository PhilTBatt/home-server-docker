import type { Found, Taps } from "../benchcam/board-find.js";
import type { FlatBoard, Spot } from "../benchcam/flat.js";
import { cornersOf } from "../benchcam/session.js";
import type { LightHub } from "./api.js";
import type * as Light from "./light.js";
import type * as Run from "./run.js";
import type { Picture, ScreenHere, Show } from "./types.js";

export type Step = "start" | "line" | "tap" | "corners" | "confirm" | "board" | "hole";
export type Busy = "camera" | "bench" | "dot" | "finding" | "board" | "hole" | null;
export type Tried = { hole: string; on: boolean; off: number | null };
export type FlowView = {
  step: Step;
  busy: Busy;
  progress: { done: number; of: number; again: boolean } | null;
  trouble: string | null;
  login: boolean;
  screen: ScreenHere | null;
  asked: boolean;
  board: FlatBoard;
  taps: Spot[];
  found: Found | null;
  lit: Spot | null;
  hole: string | null;
  off: number | null;
  score: Tried[];
};
type Bench = Extract<Awaited<ReturnType<typeof Run.lineUpBench>>, { ok: true }>["bench"];
type BoardLight = Extract<Awaited<ReturnType<typeof Run.lineUpBoard>>, { ok: true }>["light"];
export type FlowDeps = {
  hub: LightHub;
  sums: Pick<typeof Run, "lineUpBench" | "lineUpBoard" | "checkHole"> & Pick<typeof Light, "benchDot" | "holeRing">;
  why: Readonly<Record<string, string>>;
  find: (picture: Picture, taps: Taps, board: FlatBoard) => Found | null;
  follow: (picture: Picture, last: Found) => Found | null;
  picture: (settleMs: number) => Promise<Picture | null>;
  breathe: () => Promise<void>;
  leaveReady: () => void;
  random: () => number;
  changed: (view: FlowView) => void;
};

export const settleMs = 400;
export const slowSettleMs = 700;
export const outOf = 10;
export const rows = "abcdefghij";
export const farOff = 1.5;
export const noScreenWords = "No screen is showing Bench light. Open it on the laptop or projector, and pick This is the light.";
export const notShownWords = "The screen didn't light up in time. Check Bench light is still open on it, then try again.";
export const newSizeWords = "The screen changed, so the line-up no longer fits. Line it up again.";
export const pictureWords = "The camera's picture changed size or zoom, so the line-up no longer fits. Line it up again.";
export const outsideWords = "The light can't reach there. Tap somewhere the screen lights up.";
export const wentOutWords = "The light went out. Light it again.";
export const idleWords = "The camera's off, as nothing was tapped for 20 minutes.";
export const noBoardWords = "I couldn't find the holes from those four taps. Check it's the right size of board, then tap them again.";
export const lostBoardWords = "I can't see the board any more. Move your hands out of the way and try again, or show me the corners again.";
export const movedWords = "The board or the phone moved, and the light didn't follow. Line it up again.";
export const noPictureWords = "The camera didn't give a picture. Try again.";
export const wentWrongWords = "That didn't work. Try again.";

export const emptyFlow: FlowView = { step: "start", busy: null, progress: null, trouble: null, login: false, screen: null, asked: false, board: "half", taps: [], found: null, lit: null, hole: null, off: null, score: [] };

const sameSize = (a: { width: number; height: number }, b: { width: number; height: number }): boolean => a.width === b.width && a.height === b.height;

export function holesToTry(found: Pick<Found, "missing">, last: number, tried: readonly string[]): string[] {
  const every = [...rows].flatMap((row) => Array.from({ length: last }, (_, index) => `${row}${index + 1}`)).filter((hole) => !found.missing.includes(hole));
  const fresh = every.filter((hole) => !tried.includes(hole));
  return fresh.length > 0 ? fresh : every;
}

export function offWords(off: number): string {
  return off < 0.5 ? "The camera saw it land on the hole." : `The camera saw it land ${off.toFixed(1)} holes out.`;
}

export function scoreText(score: readonly Tried[]): string {
  const right = score.filter((one) => one.on).length;
  const each = score.map((one) => `${one.hole} ${one.on ? "yes" : "no"}${one.off === null ? "" : ` (camera: ${one.off.toFixed(1)} out)`}`);
  return `Bench light: ${right} out of ${score.length} on the right hole. ${each.join(", ")}`;
}

export function createCameraFlow(deps: FlowDeps) {
  const { hub, sums, why } = deps;
  let view = emptyFlow;
  let turn = 0;
  let live = false;
  let slow = false;
  let bench: Bench | null = null;
  let light: BoardLight | null = null;
  let linedScreen: ScreenHere | null = null;
  let linedPicture: { width: number; height: number } | null = null;
  let up: number | null = null;
  let dirty = true;
  let lookTrouble = false;
  let hubTrouble: { words: string; login: boolean } | null = null;

  const set = (next: Partial<FlowView>): void => {
    view = { ...view, ...next };
    deps.changed(view);
  };

  const forget = (words: string | null): void => {
    turn += 1;
    bench = null;
    light = null;
    linedScreen = null;
    linedPicture = null;
    set({ step: "line", busy: null, progress: null, trouble: words, login: false, taps: [], found: null, lit: null, hole: null, off: null });
  };

  const noteScreen = (screen: ScreenHere | null): boolean => {
    set({ screen, asked: true });
    return linedScreen === null || screen === null || (screen.nth === linedScreen.nth && sameSize(linedScreen, screen));
  };

  const show = async (mine: number, wanted: Show): Promise<boolean> => {
    if (mine !== turn || !live) return false;
    hubTrouble = null;
    dirty = true;
    up = null;
    const told = await hub.show(wanted);
    if (!live) deps.leaveReady();
    if (mine !== turn || !live) return false;
    if (!told.ok) {
      hubTrouble = told;
      return false;
    }
    if (!noteScreen(told.screen)) {
      forget(newSizeWords);
      return false;
    }
    if (told.screen === null) {
      hubTrouble = { words: noScreenWords, login: false };
      return false;
    }
    for (let go = 0; go < 2; go += 1) {
      const painted = await hub.shown(told.seq);
      if (mine !== turn || !live) return false;
      if (!painted.ok) {
        hubTrouble = painted;
        return false;
      }
      if (!noteScreen(painted.screen)) {
        forget(newSizeWords);
        return false;
      }
      if (painted.shown) {
        up = told.seq;
        return true;
      }
    }
    hubTrouble = { words: notShownWords, login: false };
    return false;
  };

  const picture = async (mine: number): Promise<Picture | null> => {
    const taken = mine === turn && live ? await deps.picture(slow ? slowSettleMs : settleMs) : null;
    if (mine !== turn || !live || taken === null) return null;
    if (linedPicture !== null && !sameSize(linedPicture, taken)) {
      forget(pictureWords);
      return null;
    }
    return taken;
  };

  const runDeps = (mine: number): Run.Deps => ({
    show: (wanted) => show(mine, wanted),
    picture: () => picture(mine),
    tell: (done, of) => {
      if (mine !== turn) return;
      const was = view.progress;
      set({ progress: { done, of, again: was !== null && (was.again || done < was.done) } });
    },
    wanted: () => mine === turn && live,
  });

  const failed = (mine: number, words: string, next: Partial<FlowView> = {}): void => {
    if (mine !== turn) return;
    const { words: said, login } = hubTrouble ?? { words, login: false };
    hubTrouble = null;
    set({ busy: null, progress: null, ...next, trouble: said, login });
    void show(mine, { kind: "dark" }).then(() => {
      hubTrouble = null;
    });
  };

  const begin = (busy: Busy, more: Partial<FlowView> = {}): number => {
    turn += 1;
    hubTrouble = null;
    lookTrouble = false;
    set({ busy, progress: null, trouble: null, login: false, ...more });
    return turn;
  };

  const guarded = async (mine: number, work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch {
      failed(mine, wentWrongWords);
    }
  };

  const askedScreen = async (): Promise<ScreenHere | null> => {
    const mine = turn;
    dirty = true;
    const told = await hub.show({ kind: "dark" });
    if (!live) deps.leaveReady();
    if (mine !== turn || !live) return null;
    if (!told.ok) {
      hubTrouble = told;
      return null;
    }
    noteScreen(told.screen);
    if (told.screen === null) hubTrouble = { words: noScreenWords, login: false };
    return told.screen;
  };

  const lineUp = (): Promise<void> => {
    forget(null);
    const mine = begin("bench");
    return guarded(mine, async () => {
      const screen = await askedScreen();
      if (mine !== turn) return;
      if (screen === null) return failed(mine, noScreenWords);
      linedScreen = screen;
      const first = await picture(mine);
      if (mine !== turn) return;
      if (first === null) return failed(mine, noPictureWords);
      linedPicture = { width: first.width, height: first.height };
      const done = await sums.lineUpBench(runDeps(mine), screen);
      if (mine !== turn) return;
      if (!done.ok) {
        slow = true;
        return failed(mine, why[done.why] ?? wentWrongWords);
      }
      bench = done.bench;
      set({ step: "tap", busy: null, progress: null });
      await show(mine, { kind: "dark" });
    });
  };

  const dot = (at: Spot): Promise<void> => {
    if (bench === null || linedScreen === null) return Promise.resolve();
    const wanted = sums.benchDot(bench, linedScreen, at);
    const mine = begin("dot", { lit: null });
    return guarded(mine, async () => {
      if (wanted === null) return failed(mine, outsideWords);
      const done = await show(mine, wanted);
      if (mine !== turn) return;
      if (!done) return failed(mine, notShownWords);
      set({ busy: null, lit: at });
    });
  };

  const findIt = (taps: Spot[]): Promise<void> => {
    const { board } = view;
    const mine = begin("finding", { taps });
    return guarded(mine, async () => {
      await show(mine, { kind: "dark" });
      if (mine !== turn) return;
      if (hubTrouble !== null) return failed(mine, notShownWords, { taps: [] });
      const taken = await picture(mine);
      if (mine !== turn) return;
      if (taken === null) return failed(mine, noPictureWords, { taps: [] });
      await deps.breathe();
      if (mine !== turn) return;
      const names = cornersOf(board);
      const found = deps.find(taken, Object.fromEntries(taps.map((tap, index) => [names[index] as string, tap])), board);
      if (found === null) return failed(mine, noBoardWords, { taps: [] });
      set({ step: "confirm", busy: null, found });
    });
  };

  const lineBoard = (): Promise<void> => {
    const { found } = view;
    if (bench === null || linedScreen === null || found === null) return Promise.resolve();
    const [plane, screen] = [bench, linedScreen];
    const mine = begin("board", { step: "board", hole: null, off: null });
    return guarded(mine, async () => {
      const done = await sums.lineUpBoard(runDeps(mine), screen, plane, found);
      if (mine !== turn) return;
      if (!done.ok) {
        slow = true;
        return failed(mine, why[done.why] ?? wentWrongWords);
      }
      light = done.light;
      set({ step: "hole", busy: null, progress: null, score: [] });
      await show(mine, { kind: "dark" });
    });
  };

  const lightUp = (again: boolean): Promise<void> => {
    const was = view.found;
    if (light === null || linedScreen === null || was === null) return Promise.resolve();
    const [lined, screen, kept] = [light, linedScreen, again ? view.hole : null];
    const mine = begin("hole", { hole: kept, off: null });
    return guarded(mine, async () => {
      if (!(await show(mine, { kind: "dark" }))) return failed(mine, notShownWords, { hole: null });
      const taken = await picture(mine);
      if (mine !== turn) return;
      if (taken === null) return failed(mine, noPictureWords, { hole: null });
      const found = deps.follow(taken, was);
      if (found === null) return failed(mine, lostBoardWords, { hole: null });
      set({ found });
      const left = kept !== null ? [kept] : holesToTry(found, found.board === "half" ? 30 : 63, view.score.map((one) => one.hole));
      let hole: string | null = null;
      let ring: Show | null = null;
      while (ring === null && left.length > 0) {
        hole = left.splice(Math.min(left.length - 1, Math.floor(deps.random() * left.length)), 1)[0] as string;
        ring = sums.holeRing(lined, screen, found, hole);
      }
      if (ring === null || hole === null) return failed(mine, outsideWords, { hole: null });
      set({ hole });
      const checked = await sums.checkHole(runDeps(mine), screen, lined, found, hole);
      if (mine !== turn) return;
      if (hubTrouble !== null) return failed(mine, notShownWords, { hole: null });
      if (checked.ok && checked.off <= farOff) {
        set({ off: checked.off });
      } else {
        set({ off: checked.ok ? checked.off : null, trouble: hasMoved(was, found) ? movedWords : checked.ok ? null : why[checked.why] ?? wentWrongWords });
      }
      if (!(await show(mine, ring))) return failed(mine, notShownWords, { hole: null });
      set({ busy: null, progress: null });
    });
  };

  return {
    view: (): FlowView => view,
    starting(): void {
      begin("camera");
    },
    refused(words: string): void {
      live = false;
      turn += 1;
      set({ ...emptyFlow, board: view.board, trouble: words });
    },
    live(): void {
      live = true;
      dirty = true;
      forget(null);
      void this.look();
    },
    stop(words: string | null = null): void {
      const was = live;
      live = false;
      turn += 1;
      bench = null;
      light = null;
      linedScreen = null;
      linedPicture = null;
      hubTrouble = null;
      if (was) deps.leaveReady();
      set({ ...emptyFlow, board: view.board, trouble: words });
    },
    async look(): Promise<void> {
      if (!live || view.step !== "line" || view.busy !== null || view.login) return;
      const mine = turn;
      const told = dirty ? await hub.show({ kind: "ready" }) : await hub.shown(0);
      if (!live) return deps.leaveReady();
      if (mine !== turn) return;
      if (told.ok) {
        dirty = false;
        set({ screen: told.screen, asked: true, ...(lookTrouble ? { trouble: null } : {}) });
      } else set({ screen: null, asked: true, trouble: told.words, login: told.login });
      lookTrouble = !told.ok;
    },
    async hold(): Promise<void> {
      if (!live || up === null || view.busy !== null || (view.lit === null && view.hole === null)) return;
      const mine = turn;
      const told = await hub.shown(up);
      if (mine !== turn || !live) return;
      if (told.ok && told.shown) return;
      if (told.ok && !noteScreen(told.screen)) return forget(newSizeWords);
      up = null;
      set({ lit: null, hole: null, off: null, trouble: told.ok ? wentOutWords : told.words, login: !told.ok && told.login });
    },
    reframed(): void {
      if (live && (bench !== null || view.busy === "bench")) forget(pictureWords);
    },
    lineUp,
    again: (): void => forget(null),
    touch(at: Spot): Promise<void> {
      if (!live) return Promise.resolve();
      if (view.step === "tap") return dot(at);
      if (view.step !== "corners" || view.busy !== null) return Promise.resolve();
      const taps = [...view.taps, at];
      if (taps.length >= 4) return findIt(taps);
      set({ taps, trouble: null, login: false });
      return Promise.resolve();
    },
    async corners(): Promise<void> {
      if (bench === null) return;
      light = null;
      const mine = begin(null, { step: "corners", taps: [], found: null, lit: null, hole: null, off: null });
      await show(mine, { kind: "dark" });
    },
    untap(): void {
      if (view.busy === null) set({ taps: view.taps.slice(0, -1) });
    },
    pickBoard(board: FlatBoard): void {
      if (view.busy === null) set({ board, taps: [] });
    },
    lineBoard,
    next: () => lightUp(false),
    showAgain: () => lightUp(true),
    judge(on: boolean): Promise<void> {
      if (view.hole === null || view.busy !== null || view.score.length >= outOf) return Promise.resolve();
      const score = [...view.score, { hole: view.hole, on, off: view.off }];
      set({ score, hole: null, off: null, trouble: null });
      if (score.length < outOf) return lightUp(false);
      const mine = turn;
      return show(mine, { kind: "dark" }).then(() => undefined);
    },
    restart(): Promise<void> {
      set({ score: [] });
      return lightUp(false);
    },
  };
}

export function hasMoved(was: Pick<Found, "h" | "pitch">, now: Pick<Found, "h">): boolean {
  const middle = ({ h }: Pick<Found, "h">): Spot => {
    const by = (h[6] as number) * 14 + (h[7] as number) * 8 + (h[8] as number);
    return { x: ((h[0] as number) * 14 + (h[1] as number) * 8 + (h[2] as number)) / by, y: ((h[3] as number) * 14 + (h[4] as number) * 8 + (h[5] as number)) / by };
  };
  const [a, b] = [middle(was), middle(now)];
  return Math.hypot(a.x - b.x, a.y - b.y) > was.pitch * 0.5;
}

export type CameraFlow = ReturnType<typeof createCameraFlow>;
