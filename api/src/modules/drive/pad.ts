import type { Sticks as PadSticks } from "../robots/controls.js";
import { bend, buttons, steady, times, type Sticks } from "./shared.js";

export const padWho = "pad";
export const padName = "Controller";
export const triggerOn = 0.5;
export const triggerOff = 0.4;
export const stickRest = 0.08;
export const padKeeps: readonly string[] = ["a", "y", "menu", "lb", "rb", "lt", "rt", "stick-up", "stick-down", "stick-left", "stick-right", "rstick-up", "rstick-down", "rstick-left", "rstick-right"];
export const padLeaves = "b";
export const padButtonsMost = Object.values(buttons).reduce((sum, bit) => sum + bit, 0);

export type PadReader = (sticks: PadSticks, held: number) => Sticks;

export function createPadReader(newBoot: () => string, now: () => number = steady): PadReader {
  let boot = "";
  let n = 0;
  let heardAt = -Infinity;
  let going = false;
  return ([across, along, turn, , , squeeze], held) => {
    if (held === padButtonsMost || now() - heardAt > times.handOverMs) {
      boot = newBoot();
      n = 0;
    }
    heardAt = now();
    going = squeeze >= (going ? triggerOff : triggerOn);
    n += 1;
    return { v: 1, boot, n, kind: "pad", go: going, drive: bend(along, stickRest, 1), slide: bend(across, stickRest, 1), spin: bend(turn, stickRest, 1), buttons: held };
  };
}
