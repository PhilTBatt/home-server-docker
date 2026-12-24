// @ts-check

/** @type {Record<string, () => Promise<{ look: import("./wall-look-pen.js").Look }>>} */
export const lookPages = {
  home: () => import("./wall-look-home.js"),
  standby: () => import("./wall-look-standby.js"),
  weather: () => import("./wall-look-weather.js"),
  train: () => import("./wall-look-train.js"),
  calendar: () => import("./wall-look-calendar.js"),
  server: () => import("./wall-look-server.js"),
  security: () => import("./wall-look-security.js"),
  night: () => import("./wall-look-night.js"),
  talk: () => import("./wall-look-talk.js"),
  phone: () => import("./wall-look-phone.js"),
  printer: () => import("./wall-look-printer.js"),
  dealwatch: () => import("./wall-look-deals.js"),
  games: () => import("./wall-look-games.js"),
  library: () => import("./wall-look-library.js"),
  music: () => import("./wall-look-music.js"),
  how: () => import("./wall-look-how.js"),
  ask: () => import("./wall-look-ask.js"),
  settings: () => import("./wall-look-settings.js"),
  departures: () => import("./wall-look-departures.js"),
  sky: () => import("./wall-look-sky.js"),
  morning: () => import("./wall-look-morning.js"),
  daymap: () => import("./wall-look-daymap.js"),
  leave: () => import("./wall-look-leave.js"),
  overnight: () => import("./wall-look-morning.js"),
};
