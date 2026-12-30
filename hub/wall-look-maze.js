// @ts-check

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => draw.kind === "maze",
  paint: () => undefined,
  rests: () => true,
};
