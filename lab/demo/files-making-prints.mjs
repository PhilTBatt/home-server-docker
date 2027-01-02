const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;

const colours = {
  teal: ["Sea teal", "#3FB8A8", "PLA"],
  orange: ["Marmalade", "#F08A3C", "PLA"],
  yellow: ["Mustard", "#E8B93C", "PLA"],
  blue: ["Cornflower", "#6E97E8", "PLA"],
  grey: ["Slate grey", "#6B7686", "PETG"],
  white: ["Chalk white", "#F2F0EA", "PLA"],
  black: ["Soft black", "#26282C", "TPU 95A"],
};

const printed = [
  ["Plant pot saucer", 71, 64, 22, "teal", "finished", "garden", "yes", ""],
  ["Cable comb", 66, 38, 9, "blue", "finished", "desk", "partly", "The slots are a touch tight for the thick lead."],
  ["Drawer divider", 62, 142, 58, "white", "finished", "kitchen", "yes", "Two of these fit the cutlery drawer exactly."],
  ["Drawer divider", 61, 139, 58, "white", "finished", "kitchen", "yes", ""],
  ["Robot leg", 55, 47, 12, "orange", "failed", "robot", "no", "Came off the bed a third of the way up. Needs a brim.", ["didn't stick"]],
  ["Cable comb", 47, 41, 10, "blue", "finished", "desk", "yes", "Slots half a millimetre wider. Perfect."],
  ["Bag clip", 44, 26, 6, "yellow", "finished", "kitchen", "yes", ""],
  ["Dog tag for Biscuit", 40, 22, 4, "orange", "finished", null, "yes", "Rounded the edges so it doesn't catch in the fur."],
  ["Shelf bracket", 36, 196, 74, "grey", "finished", "shelves", "yes", "Held 8 kg on the kitchen scales for a day."],
  ["Headphone hook", 31, 72, 19, "white", "finished", "desk", "yes", ""],
  ["Phone stand", 27, 118, 37, "blue", "stopped", "desk", null, "Wrong colour, stopped it."],
  ["Phone stand", 22, 121, 38, "teal", "finished", "desk", "yes", ""],
  ["Feet for the speaker", 18, 54, 11, "black", "finished", "desk", "partly", "Printed slower and it still strings a little.", ["stringing"]],
  ["Honeycomb pen pot", 15, 226, 69, "yellow", "finished", "desk", "yes", "Scissors fit. So do far too many pens."],
  ["Planetary fidget gears", 8, 163, 41, "orange", "finished", "gears", "partly", "Turns, but the ring wants a wider gap.", ["wrong size"]],
  ["Robot leg", 5, 49, 12, "orange", "finished", "robot", "yes", "With a brim this time. Solid."],
  ["Robot leg", 4.8, 49, 12, "orange", "finished", "robot", "yes", ""],
  ["Twisted vase", 2.9, 187, 46, "teal", "finished", "gifts", "yes", "One wall, no seams. Looks like a shop one."],
  ["Case for the weather station", 0.9, 94, 27, "grey", "finished", "weather", "yes", "The screen clips in from behind."],
];

const made = [
  ["Weather station on the breadboard", 11, "weather", "Temperature, damp and pressure on the small screen, all off one pair of wires.", "yes", []],
  ["Shortcut pad, first go", 33, "desk", "Keypad and dial work. The screen was upside down until the last two pins were swapped.", "partly", ["wiring"]],
  ["Night light for the stairs", 52, null, "Comes on by itself when it gets dark. Took an evening.", "yes", []],
];

const wanted = [
  ["Ring gear with a wider gap", 0.7, "0.25 mm instead of 0.15", "Planetary fidget gears"],
  ["Two more robot legs", 1.9, "Orange, with a brim", null],
  ["Hook for the dog lead", 4, null, "Headphone hook"],
  ["Lid for the pen pot", 7, null, "Honeycomb pen pot"],
  ["Cable comb for the TV", 12, null, "Cable comb", 47],
  ["Vase for the windowsill", 14, "Teal if there's enough left", "Twisted vase", 3],
];

const spools = [
  ["teal", "Fernprint", 1899, 1000, false, 74],
  ["orange", "Fernprint", 1899, 1000, false, 58],
  ["blue", "Plainspool", 1450, 1000, true, 80],
  ["yellow", "Plainspool", 1450, 1000, true, 47],
  ["white", "Plainspool", 1399, 1000, true, 90],
  ["grey", "Fernprint", 2199, 1000, true, 41],
  ["black", "Fernprint", 2450, 500, true, 24],
];

const pricePerKwh = 24.5;
const tenth = (value) => Math.round(value * 10) / 10;
const priceOf = (key) => spools.find((one) => one[0] === key);
const fileNames = (title) => `${title.toLowerCase().replaceAll(" ", "-")}.gcode.3mf`;

export function workshop({ now, idOf, models }) {
  const stamp = (at) => new Date(at).toISOString();
  const prints = printed.map(([title, days, minutes, grams, key, result], index) => {
    const [, hex, type] = colours[key];
    const endedAt = Math.min(now - 12 * minuteMs, now - days * dayMs);
    const layers = Math.round(60 + minutes * 1.4);
    const share = result === "finished" ? 1 : result === "failed" ? 0.34 : 0.12;
    const took = Math.round(minutes * share);
    const used = tenth(grams * share);
    const [, , pence, whole] = priceOf(key);
    return { id: idOf(`print ${index}`, 12), name: fileNames(title), title, plate: 1, startedAt: stamp(endedAt - took * minuteMs), endedAt: stamp(endedAt), result, minutes: took, layer: Math.round(layers * share), layers, percent: Math.round(share * 100), estimateMinutes: minutes + 3, grams: used, filaments: [{ type, colour: hex, grams }], loaded: { type, colour: hex }, errors: [], frame: false, hot: false, energyWh: Math.round(took * 1.5 + 30), pencePerKwh: pricePerKwh, filamentPence: tenth((used * pence) / whole) };
  });
  const settings = (key, title) => ({ layerHeight: title === "Twisted vase" ? 0.16 : 0.2, nozzleTemp: key === "grey" ? 245 : key === "black" ? 230 : 220, bedTemp: key === "grey" ? 70 : 60, infill: title === "Shelf bracket" ? 40 : 15, walls: title === "Shelf bracket" ? 4 : 2, bedType: "Textured PEI", profile: null, filamentProfile: null, supports: title === "Phone stand", speed: null });
  const entries = printed.map(([title, , , , key, , tag, worked, notes, wrong = []], index) => {
    const print = prints[index];
    const electricityPence = tenth((print.energyWh / 1000) * pricePerKwh);
    return {
      id: idOf(`log ${index}`, 12), kind: "print", at: print.endedAt, title, own: models.has(title), guide: null, tag, notes, worked, wrong, photos: [],
      print: { id: print.id, name: print.name, plate: 1, result: print.result, minutes: print.minutes, grams: print.grams, filament: { type: colours[key][2], colour: colours[key][0], hex: colours[key][1], brand: priceOf(key)[1], spool: idOf(`spool ${key}`) }, settings: settings(key, title), cost: { energyWh: print.energyWh, pencePerKwh: pricePerKwh, electricityPence, filamentPence: print.filamentPence, totalPence: tenth(electricityPence + print.filamentPence) } },
      model: models.has(title) ? { kind: "library", id: models.get(title), title, by: "name" } : null,
    };
  });
  const builds = made.map(([title, days, tag, notes, worked, wrong]) => ({ id: idOf(title, 12), kind: "build", at: stamp(now - days * dayMs), title, own: true, print: null, guide: null, model: null, tag, notes, worked, wrong, photos: [] }));
  const list = wanted.map(([text, days, note, model, done]) => ({ id: idOf(`want ${text}`), text, at: stamp(now - (done === undefined ? days : days + done) * dayMs), note, done: done === undefined ? null : stamp(now - done * dayMs), model: model === null ? null : { id: models.get(model), title: model } }));
  return { prints: prints.toReversed(), entries: [...entries, ...builds].sort((a, b) => b.at.localeCompare(a.at)), wanted: list };
}

export function spoolsOf({ now, idOf, prints }) {
  const stamp = (at) => new Date(at).toISOString();
  return spools.map(([key, brand, pricePence, gramsNew, boxed, days]) => {
    const [name, hex, type] = colours[key];
    const started = { teal: 690, orange: 790, blue: 540, yellow: 980, white: 430, grey: 720, black: 490 }[key];
    let left = started;
    const uses = prints.toReversed().filter((one) => one.loaded.colour === hex && Date.parse(one.endedAt) > now - days * dayMs).map((one) => {
      left = tenth(left - one.grams);
      return { at: one.endedAt, print: one.id, grams: one.grams, left, pence: one.filamentPence, why: one.result === "finished" ? "print" : "part print" };
    });
    return { id: idOf(`spool ${key}`), type, colour: { name, hex }, brand, pricePence, bought: stamp(now - (days + 3) * dayMs).slice(0, 10), shop: "Fernley Makers", gramsNew, gramsLeft: left, boxed, since: stamp(now - days * dayMs), on: null, toldOut: false, added: stamp(now - days * dayMs), uses: uses.toReversed() };
  });
}
