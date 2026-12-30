// @ts-check

/** @type {Record<string, string>} */
export const lookFiles = {
  bench: "./dist/wall-look-bench.js",
  home: "./wall-look-home.js",
  standby: "./wall-look-standby.js",
  weather: "./wall-look-weather.js",
  train: "./wall-look-train.js",
  calendar: "./wall-look-calendar.js",
  server: "./wall-look-server.js",
  security: "./wall-look-security.js",
  night: "./wall-look-night.js",
  talk: "./wall-look-talk.js",
  phone: "./wall-look-phone.js",
  printer: "./wall-look-printer.js",
  dealwatch: "./wall-look-deals.js",
  games: "./wall-look-games.js",
  library: "./wall-look-library.js",
  music: "./wall-look-music.js",
  how: "./wall-look-how.js",
  ask: "./wall-look-ask.js",
  settings: "./wall-look-settings.js",
  departures: "./wall-look-departures.js",
  sky: "./wall-look-sky.js",
  morning: "./wall-look-morning.js",
  daymap: "./wall-look-daymap.js",
  leave: "./wall-look-leave.js",
  overnight: "./wall-look-morning.js",
  robots: "./wall-look-robots.js",
  drive: "./wall-look-drive.js",
  inbox: "./wall-look-inbox.js",
  myroom: "./wall-look-room.js",
  maze: "./wall-look-maze.js",
};

/** @type {Record<string, () => Promise<{ look: import("./wall-look-pen.js").Look }>>} */
export const lookPages = Object.fromEntries(Object.entries(lookFiles).map(([id, file]) => [id, () => import(file)]));

export const aheadMs = 700;

/** @param {{ pages: (() => Promise<unknown>)[], later: (run: () => void, ms: number) => unknown, may: () => boolean }} parts */
export function readAhead({ pages, later, may }) {
  const left = [...pages];
  const next = () => {
    if (left.length === 0) return;
    if (!may()) return void later(next, aheadMs);
    void /** @type {() => Promise<unknown>} */ (left.shift())().then(() => later(next, aheadMs), () => undefined);
  };
  later(next, aheadMs);
}
