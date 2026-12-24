// @ts-check
import { city } from "./wall-look-things.js";
import { lookTheme } from "./wall-look-pen.js";

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 1,
  fits: (_tab, draw) => typeof draw.clock === "string" && typeof draw.city === "boolean",
  paint(pen, f) {
    const draw = /** @type {{ clock: string, city: boolean }} */ (f.draw);
    if (!draw.city) {
      pen.text(draw.clock, 1262, 500, 250, lookTheme.soft, f.a, "center", 600);
      return;
    }
    pen.model(city(0), 6, 1250, 640, 56, f.a, { thin: true, spin: 0, sway: 0, c: "field", flat: true });
  },
  rests: () => true,
};
