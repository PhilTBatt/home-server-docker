// @ts-check

/**
 * @typedef {import("./wall-explorer.js").HeardDevice} HeardDevice
 * @typedef {{ title: string, short: string, how: string, open: string | null }} CastWay
 * @typedef {{ name: string, how: string }} CastTarget
 * @typedef {{ targets: CastTarget[], more: number }} CastFound
 */

export const castTargetsShown = 6;
export const castCardNote = "The hub can't start a cast by itself: a web page can only cast with Google's own script from the internet, which the hub's pages never load. These ways need nothing new on the hub.";

const hostPattern = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?(?::\d{1,5})?$/i;

/**
 * @param {string} host
 * @returns {CastWay[]}
 */
export function castWays(host) {
  const wall = hostPattern.test(host) ? `https://${host}/wall.html` : "the wall's address";
  return [
    { title: "From this phone", short: "Open the wall for casting, then Cast", how: "To the projector or a Google TV: open the wall for casting and tap Start, then swipe down twice from the top, tap Cast and pick the TV. Google Cast shows the whole phone, so keep other apps closed.", open: "/wall.html?cast=1" },
    { title: "From the Xbox", short: "Edge, pair, full screen", how: `Open Microsoft Edge on the Xbox and go to ${wall}, click past the certificate warning, pair it with the code it shows (Pair a screen, below), then press the menu button for full screen.`, open: null },
    { title: "From a laptop", short: "Chrome, Cast tab", how: `To the projector or a Google TV: open ${wall} on the laptop, then Chrome's menu, Cast, and Cast tab.`, open: null },
  ];
}

/**
 * @param {HeardDevice} device
 * @returns {string | null}
 */
export function castHow(device) {
  const whats = new Set(device.services.map((service) => service.what));
  if (whats.has("Google Cast")) return "Google Cast: cast this phone or a laptop's Chrome tab to it";
  if (device.uses.includes("xbox")) return "Xbox: open the wall in Edge on it";
  if (whats.has("AirPlay")) return "AirPlay: not from an Android phone";
  if (device.uses.includes("tv")) return "A TV launcher: no way to cast to it without a new app";
  return null;
}

/**
 * @param {HeardDevice[]} devices
 * @returns {CastFound}
 */
export function castFound(devices) {
  /** @type {CastTarget[]} */
  const all = [];
  for (const device of devices) {
    const how = castHow(device);
    if (how !== null) all.push({ name: device.name, how });
  }
  return { targets: all.slice(0, castTargetsShown), more: Math.max(0, all.length - castTargetsShown) };
}

/**
 * @param {CastFound} found
 * @returns {string}
 */
export function castFoundLine(found) {
  if (found.targets.length === 0) return "The explorer hasn't heard anything to cast to yet.";
  const count = found.targets.length + found.more;
  return `The explorer heard ${count} ${count === 1 ? "screen" : "screens"} to cast to${found.more > 0 ? `, ${found.more} not listed` : ""}.`;
}
