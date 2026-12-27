// @ts-check
import { lookTheme } from "./wall-look-pen.js";

export const openingWords = "Opening the drive screen";

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => draw.look === "drive",
  paint(pen, f) {
    pen.text(openingWords, 1262, 540, 34, lookTheme.soft, f.a, "center", 600);
  },
  rests: () => true,
};
