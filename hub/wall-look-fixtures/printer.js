// @ts-check
import { holdShape } from "../wall-look-printer.js";

/** @typedef {import("../wall-look-print.js").Outline} Outline */

const turn = Math.PI * 2;

/** @param {number} count @param {(share: number) => [number, number]} at @returns {number[]} */
const ring = (count, at) => Array.from({ length: count }, (_, i) => at(i / count)).flat().map(Math.round);
/** @param {number} x @param {number} y @param {number} w @param {number} d @returns {number[]} */
const box = (x, y, w, d) => [x, y, x + w, y, x + w, y + d, x, y + d];
/** @param {number} count @param {number} tall @param {(up: number) => number[][]} loops @returns {Outline["layers"]} */
const layers = (count, tall, loops) => Array.from({ length: count }, (_, i) => ({ n: Math.round(((i + 1) * 220) / count), z: Math.round((tall * (i + 1)) / count), loops: loops((i + 1) / count) }));

/** @type {Outline} */
export const lampshade = {
  v: 1,
  from: "gcode",
  size: [820, 800, 1240],
  layers: layers(48, 1240, (up) => [-16, 0].map((thin) => ring(90, (share) => {
    const round = 380 + thin - 90 * (up - 0.35) ** 2 * 4 + 24 * Math.cos(9 * share * turn + up * 4.4);
    return [1280 + round * Math.cos(share * turn + up * 1.9), 1280 + round * Math.sin(share * turn + up * 1.9)];
  })).reverse()),
};
/** @type {Outline} */
export const sensorCase = { v: 1, from: "gcode", size: [860, 560, 220], layers: layers(40, 220, (up) => (up < 0.12 ? [box(850, 1000, 860, 560)] : up < 0.55 ? [box(850, 1000, 860, 560), box(874, 1024, 812, 512)] : [box(850, 1000, 860, 560), box(874, 1024, 812, 512), box(1600, 1180, 60, 200)].slice(0, 2))) };
/** @type {Outline} */
export const clips = { v: 1, from: "gcode", size: [1300, 100, 120], layers: layers(30, 120, (up) => [0, 1, 2, 3].flatMap((i) => (up < 0.4 ? [box(630 + i * 340, 1030, 280, 100)] : [box(630 + i * 340, 1030, 50, 100), box(860 + i * 340, 1030, 50, 100)]))) };
/** @type {Outline} */
export const hook = { v: 1, from: "mesh", size: [300, 420, 700], layers: layers(48, 700, (up) => (up < 0.12 ? [box(1130, 1070, 300, 420)] : up < 0.3 ? [box(1130, 1070, 300, 70), box(1130, 1430, 300, 60)] : [box(1130, 1070, 300, 70)])) };

holdShape("p0123abcd01", lampshade);
holdShape("p0000000a01", clips);
holdShape("p0000000b01", sensorCase);
holdShape("m0000000c000", hook);

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", rows: [], sub: "", ...body } });
const live = { kind: "live", clock: "18:24" };
/** @param {any} [more] */
const draw = (more = {}) => ({ kind: "printing", share: 0.645, shape: "p0123abcd01", camera: live, plate: "0123abcd01", bed: 256, ...more });
/** @param {string} name @param {string} note @param {string} tone @param {any} [more] */
const card = (name, note, tone, more = {}) => ({ name, note, more: null, tone, shape: null, picture: null, ...more });

const printing = tab("printer", "Printing", { kick: "Going well", big: "64%", sub: "Done at about 20:10, 1 h 46 to go.", tone: "media", rows: [["Layer", "142 of 220"], ["Nozzle", "220°"], ["Bed", "60°"]], draw: draw() });
const frame = tab("frame", "Last frame", { kick: "The camera, 18:24", big: "Looks fine", sub: "I looked at 18:20. I look every five minutes.", tone: "jarvis", rows: [["Looked", "21 times"], ["Worried", "never"], ["Timelapse", "143 pictures so far"]], draw: draw({ lapse: null, look: { words: "Looks fine", tone: "watch" } }) });
const plate = tab("plate", "The plate", { kick: "From above", big: "One part", sub: "82 × 80 mm, on a 256 plate.", tone: "civic", rows: [["Sliced for", "a textured plate"], ["Uses", "86 g"], ["Left on the reel", "about 357 g"]], draw: draw({ kind: "plate", words: "256 mm" }) });
const cards = [card("Cable clips", "22 min", "watch", { shape: "p0000000a01" }), card("Sensor case", "48 min", "jarvis", { shape: "p0000000b01" }), card("Headphone hook", "not sliced yet", "civic", { shape: "m0000000c000" })];
const models = tab("models", "Models", { kick: "Your models", big: "2 ready", sub: "12 saved. Start one from your phone when this one’s done.", tone: "watch", rows: [["Shortest", "Cable clips, 22 min"], ["Longest", "Sensor case, 48 min"], ["Find more", "“find me a hook”"]], draw: { kind: "models", cards, found: null } });

/** @param {any[]} tabs @param {any} [more] */
const page = (tabs, more = {}) => ({ kind: "look", id: "printer", title: "The printer", under: "Twisted lampshade", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: "printer", guest: false, tabs, ...more });
/** @param {any} one @param {any} more */
const swap = (one, more) => ({ ...one, body: { ...one.body, ...more } });

export const full = page([printing, frame, plate, models]);
export const early = page([swap(printing, { kick: "Printing", big: "4%", sub: "Done at about 23:40, 5 h 16 to go.", draw: draw({ share: 0.04 }) }), frame, plate, models]);
export const flat = page([swap(printing, { big: "51%", draw: draw({ share: 0.51, shape: "p0000000b01" }) }), frame, swap(plate, { sub: "86 × 56 mm, on a 256 plate.", draw: draw({ kind: "plate", words: "256 mm", share: 0.51, shape: "p0000000b01" }) }), models], { under: "Sensor case" });
export const several = page([swap(printing, { big: "30%", draw: draw({ share: 0.3, shape: "p0000000a01" }) }), frame, swap(plate, { big: "Four parts", sub: "130 × 10 mm, on a 256 plate.", draw: draw({ kind: "plate", words: "256 mm", share: 0.3, shape: "p0000000a01" }) }), models], { under: "Cable clips" });
export const noshape = page([swap(printing, { kick: "Printing", draw: draw({ shape: null, plate: null, words: "Started somewhere else, so there’s no shape" }) }), swap(frame, { state: "waiting", kick: "The camera", big: "No picture yet", sub: "Camera is off on the printer: turn on Video in the camera options on its screen.", tone: "soft", draw: draw({ shape: null, plate: null, camera: { kind: "none", words: "Camera is off on the printer" }, lapse: null, look: null }) }), models], { under: "Started somewhere else" });
export const waiting = page([swap(printing, { kick: "Preparing", big: "Getting ready", sub: "Heating the bed. Nozzle 120° of 220°, bed 45° of 60°.", rows: [["Nozzle", "120° of 220°"], ["Bed", "45° of 60°"], ["Done at", "about 23:40"]], draw: draw({ kind: "preparing", share: 0 }) }), frame, plate, models]);
export const paused = page([swap(printing, { kick: "At 64%", big: "Paused", sub: "The filament’s run out.", tone: "next", draw: draw({ kind: "paused" }) }), frame, plate, models]);
export const broken = page([swap(printing, { kick: "Failed 16:10", big: "It failed", sub: "The first layer didn’t stick.", tone: "bad", rows: [["Got to layer", "110 of 220"]], draw: draw({ kind: "ended", share: 0.5, camera: { kind: "last", id: "0123456789ab", clock: "16:10" } }) }), models]);
export const ended = page([
  swap(printing, { kick: "Finished 16:10", big: "It’s done", sub: "It took 5 h 12. Take it off once the bed’s cool.", tone: "watch", rows: [["Took", "5 h 12"], ["Cost", "£1.84"], ["Used", "86 g"]], draw: draw({ kind: "ended", share: 1, camera: { kind: "last", id: "0123456789ab", clock: "16:10" } }) }),
  swap(frame, { kick: "The camera, 16:10", big: "The whole print", sub: "Every picture I kept, from the first layer to the last.", rows: [["Timelapse", "143 pictures"], ["Ended", "16:10"]], draw: draw({ kind: "ended", share: 1, camera: { kind: "last", id: "0123456789ab", clock: "16:10" }, lapse: { id: "0123456789ab", frames: Array.from({ length: 143 }, (_, i) => i + 1), fps: 10 }, look: null }) }),
  plate,
  models,
]);
export const idle = page([swap(printing, { state: "empty", kick: "The printer", big: "Nothing printing", sub: "PLA is loaded, about 412 g of it. Start one from your phone.", rows: [["Loaded", "PLA, about 412 g"]], draw: draw({ kind: "idle", share: null, shape: null, camera: null, plate: null }) }), swap(models, { kick: "Nothing printing", sub: "12 saved. Start one from your phone.", rows: [["Loaded", "PLA, about 412 g"], ["Shortest", "Cable clips, 22 min"], ["Longest", "Sensor case, 48 min"]] })], { under: "Nothing printing", opens: "models" });
export const found = page([printing, frame, plate, swap(models, { kick: "Found: headphone hook", big: "9 to look at", sub: "Each one says who made it and its licence. The links are on your phone, under Models.", tone: "jarvis", rows: [], flip: { on: "My own", off: "What I found", words: { kick: "Your models", big: "2 ready", sub: "12 saved. Start one from your phone when this one’s done.", rows: [["Shortest", "Cable clips, 22 min"]] } }, draw: { kind: "models", cards, found: [card("A headphone hook for thick…", "by Somebody", "watch", { more: "CC BY-NC-SA" }), card("Desk hook", "maker not given", "jarvis", { more: "licence not stated" }), card("Under-shelf hanger", "by Another Maker", "civic", { more: "CC0" })] } })]);
export const long = page([swap(printing, { sub: "The nozzle’s temperature isn’t what it should be. Done at about 20:10, 1 h 46 to go.", kick: "Needs a look", tone: "bad" }), swap(models, { draw: { kind: "models", cards: [card("Replacement battery door…", "3 h 12", "watch"), card("Supercalifragilisticexpiali…", "ready to print", "jarvis")], found: null } })], { under: "A really very long name for a print that somebody typed without stopping" });
export const empty = page([swap(printing, { state: "empty", kick: "The printer", big: "Nothing printing", sub: "Start one from your phone.", rows: [], draw: draw({ kind: "idle", share: null, shape: null, camera: null, plate: null }) }), swap(models, { state: "empty", kick: "Nothing printing", big: "No models yet", sub: "Share a 3MF or an STL to Home Hub from your phone, and it’s kept here.", tone: "jarvis", rows: [], draw: null })], { under: "Nothing printing", opens: "models" });
export const failed = page([swap(printing, { state: "failed", kick: "No answer", big: "From the printer", sub: "It may be switched off. It last worked at 18:05. I’ll keep trying.", tone: "stone", rows: [], draw: null }), models], { under: "Not answering" });
export const guest = page([], { under: "Private while guests are here", guest: true });
