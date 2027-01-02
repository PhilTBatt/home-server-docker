import type { LightHub } from "../benchlight/api.js";
import { newSizeWords, noScreenWords, notShownWords, settleMs, slowSettleMs, wentOutWords, wentWrongWords } from "../benchlight/camera-flow.js";
import type { ScreenHere, Show } from "../benchlight/types.js";
import type { dotFor, Lamp, lampReaches, lineUpLight, Solid } from "./point.js";
import type { From, Made } from "./scan.js";
import type { Lens, Picture } from "./types.js";
import { behindLightWords, landWords, lightWhys, noLightThereWords, tapWords } from "./words.js";

export type LightView = { ready: boolean; busy: boolean; done: number; of: number; words: string | null; wrong: boolean; login: boolean; lit: boolean };
export type LightSums = { lineUpLight: typeof lineUpLight; lampReaches: typeof lampReaches; dotFor: typeof dotFor };
export type LightDeps = {
  hub: LightHub;
  sums: () => Promise<LightSums>;
  picture: (settleMs: number) => Promise<Picture | null>;
  camera: () => number;
  leaveReady: () => void;
  changed: (view: LightView) => void;
};
export type LightFlow = ReturnType<typeof createLightFlow>;

export const noLight: LightView = { ready: false, busy: false, done: 0, of: 0, words: null, wrong: false, login: false, lit: false };
export const spotWide = 2.5;

export function onMat({ shift, by }: Pick<From, "shift" | "by">, at: ArrayLike<number>): number[] {
  return [0, 1, 2].map((k) => at[k] / by + shift[k]);
}

export function matSolid({ positions, indices, from }: Pick<Made, "positions" | "indices" | "from">): Solid {
  return { positions: Float32Array.from(positions, (v, i) => v / from.by + from.shift[i % 3]), indices };
}

export function lensFor({ lenses }: Pick<From, "lenses">, camera: number, size: { width: number; height: number }): Lens | null {
  return lenses.find((one) => one.camera === camera && one.width === size.width && one.height === size.height)?.lens ?? null;
}

export function createLightFlow(deps: LightDeps) {
  const { hub } = deps;
  let view = noLight;
  let turn = 0;
  let used = false;
  let slow = false;
  let up: number | null = null;
  let lined: { lamp: Lamp; solid: Solid; screen: ScreenHere; from: From; sums: LightSums } | null = null;
  let trouble: { words: string; login: boolean } | null = null;

  const set = (next: Partial<LightView>): void => {
    view = { ...view, ...next };
    deps.changed(view);
  };
  const failed = (words: string): void => {
    const said = trouble ?? { words, login: false };
    trouble = null;
    set({ busy: false, lit: false, words: said.words, login: said.login, wrong: true });
  };
  const same = (one: ScreenHere, other: ScreenHere): boolean => one.nth === other.nth && one.width === other.width && one.height === other.height;
  const show = async (mine: number, wanted: Show, screen: ScreenHere | null): Promise<ScreenHere | null> => {
    trouble = null;
    up = null;
    used = true;
    const told = await hub.show(wanted);
    if (mine !== turn) {
      if (!used) deps.leaveReady();
      return null;
    }
    if (!told.ok) {
      trouble = told;
      return null;
    }
    if (told.screen === null) {
      trouble = { words: noScreenWords, login: false };
      return null;
    }
    if (screen !== null && !same(screen, told.screen)) {
      lined = null;
      trouble = { words: newSizeWords, login: false };
      set({ ready: false });
      return null;
    }
    for (let go = 0; go < 2; go += 1) {
      const painted = await hub.shown(told.seq);
      if (mine !== turn) return null;
      if (!painted.ok) {
        trouble = painted;
        return null;
      }
      if (painted.shown) {
        up = told.seq;
        return told.screen;
      }
    }
    trouble = { words: notShownWords, login: false };
    return null;
  };

  return {
    view: (): LightView => view,
    async lineUp(made: Pick<Made, "positions" | "indices" | "from">): Promise<boolean> {
      turn += 1;
      const mine = turn;
      lined = null;
      set({ ...noLight, busy: true });
      try {
        const screen = await show(mine, { kind: "dark" }, null);
        if (mine !== turn) return false;
        if (screen === null) return failed(noScreenWords), false;
        const sums = await deps.sums();
        const first = await deps.picture(slow ? slowSettleMs : settleMs);
        if (mine !== turn) return false;
        const solid = matSolid(made);
        const out = await sums.lineUpLight(
          {
            show: async (wanted) => (await show(mine, wanted, screen)) !== null,
            picture: () => (mine === turn ? deps.picture(slow ? slowSettleMs : settleMs) : Promise.resolve(null)),
            tell: (done, of) => {
              if (mine === turn) set({ done, of });
            },
            wanted: () => mine === turn,
          },
          screen,
          solid,
          first === null ? null : lensFor(made.from, deps.camera(), first),
        );
        if (mine !== turn) return false;
        if (!out.ok) {
          slow = true;
          const said = trouble;
          await show(mine, { kind: "dark" }, null);
          if (mine !== turn) return false;
          trouble = said;
          return failed(lightWhys[out.why]), false;
        }
        const dark = await show(mine, { kind: "dark" }, screen);
        if (mine !== turn) return false;
        if (dark === null) return failed(wentWrongWords), false;
        lined = { lamp: out.lamp, solid, screen, from: made.from, sums };
        set({ ...noLight, ready: true, words: `${tapWords} ${landWords(out.off)}` });
        return true;
      } catch {
        if (mine === turn) failed(wentWrongWords);
        return false;
      }
    },
    async point(at: ArrayLike<number>): Promise<void> {
      if (lined === null) return;
      const { lamp, solid, screen, from, sums } = lined;
      turn += 1;
      const mine = turn;
      const there = onMat(from, at);
      const wanted = sums.dotFor(lamp, there, spotWide);
      const reached = wanted !== null && sums.lampReaches(lamp, solid, there);
      set({ busy: true, words: null, wrong: false, login: false, lit: false });
      try {
        const done = await show(mine, reached ? wanted : { kind: "dark" }, screen);
        if (mine !== turn) return;
        if (done === null) return failed(notShownWords);
        if (!reached) return failed(wanted === null ? noLightThereWords : behindLightWords);
        set({ busy: false, lit: true });
      } catch {
        if (mine === turn) failed(wentWrongWords);
      }
    },
    async dark(): Promise<void> {
      turn += 1;
      const mine = turn;
      set({ busy: false, lit: false, words: tapWords, wrong: false, login: false });
      await show(mine, { kind: "dark" }, lined?.screen ?? null);
      if (mine === turn && trouble !== null) failed(wentWrongWords);
    },
    async hold(): Promise<void> {
      if (up === null || view.busy || !view.lit) return;
      const mine = turn;
      const told = await hub.shown(up);
      if (mine !== turn || (told.ok && told.shown)) return;
      up = null;
      trouble = told.ok ? null : told;
      failed(wentOutWords);
    },
    stop(words: string | null): void {
      turn += 1;
      up = null;
      lined = null;
      if (used) deps.leaveReady();
      used = false;
      set({ ...noLight, words, wrong: words !== null });
    },
  };
}
