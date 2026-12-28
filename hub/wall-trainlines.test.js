// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { detailEvery, detailPages } from "./wall-cards.js";
import { shapeFeature } from "./wall-geo.js";
import { pageGroups } from "./wall-pages.js";
import { isTrainLinesDrawer, isViewsName } from "./wall-preact.js";
import { askHint, diagramView, optionText, plot, readDiagramPage, readTrainMapPage, trainMapRoom, trainMapShapes, trainMapView, xOf, yOf } from "./wall-trainlines.js";

const minute = 60_000;
const t0 = Date.UTC(2026, 2, 10, 8, 0);

/** @type {import("./wall-trainlines.js").DiagramPage} */
const diagram = {
  kind: "traindiagram",
  state: "ok",
  why: null,
  standIn: true,
  what: "journeys",
  from: "Alpha Central",
  to: "Golf Lane",
  mode: "after",
  time: "08:00",
  day: "today",
  at: t0 + 10 * minute,
  startMs: t0,
  endMs: t0 + 60 * minute,
  ticks: [{ ms: t0, label: "08:00" }, { ms: t0 + 30 * minute, label: "08:30" }, { ms: t0 + 60 * minute, label: "09:00" }],
  stations: [{ name: "Alpha Central", kind: "end" }, { name: "Bravo Junction", kind: "change" }, { name: "Echo Bridge", kind: "change" }, { name: "Golf Lane", kind: "end" }],
  lines: [
    { option: 0, headcode: "2A34", ride: [[0, t0 + 4 * minute], [1, t0 + 13 * minute]], before: [], after: [[1, t0 + 13 * minute], [2, t0 + 30 * minute]], full: true, late: 1, cancelled: false },
    { option: 0, headcode: "1C95", ride: [[1, t0 + 20 * minute], [3, t0 + 33 * minute]], before: [], after: [], full: true, late: null, cancelled: false },
    { option: 1, headcode: "2A57", ride: [[0, t0 + 19 * minute], [2, t0 + 52 * minute]], before: [], after: [], full: false, late: null, cancelled: false },
    { option: 1, headcode: "1D83", ride: [[2, t0 + 54 * minute], [3, t0 + 58 * minute]], before: [], after: [], full: true, late: null, cancelled: true },
  ],
  meets: [
    { option: 0, row: 1, arrives: t0 + 13 * minute, departs: t0 + 20 * minute, minutes: 7, need: 5, ok: true, tight: false },
    { option: 1, row: 2, arrives: t0 + 52 * minute, departs: t0 + 54 * minute, minutes: 2, need: 5, ok: false, tight: true },
  ],
  options: [
    { departs: "08:04", arrives: "08:33", minutes: 29, changes: 1, tight: false, gone: false, fastest: true, fewest: false },
    { departs: "08:19", arrives: "08:58", minutes: 39, changes: 1, tight: true, gone: false, fastest: false, fewest: false },
  ],
  hidden: 2,
  endsOnly: 1,
  credit: "Made-up trains",
};

/** @type {import("./wall-trainlines.js").TrainMapPage} */
const map = {
  kind: "trainmap",
  state: "ok",
  why: null,
  standIn: true,
  at: t0,
  places: 8,
  credit: "Made-up trains. Made-up station places",
  trains: [
    { source: "shown", label: "08:21 from Charlie Parkway", tone: "accent", path: [[[2.65, 55.38], [3.1, 55.15], [4.2, 55.5]]], gaps: [[[4.2, 55.5], [4.6, 55.35]]], stops: [{ at: [2.65, 55.38], name: "Charlie Parkway", end: true }, { at: [3.1, 55.15], name: "Delta Road", end: false }, { at: [4.2, 55.5], name: "Echo Bridge", end: true }], dot: { at: [2.9, 55.25], kind: "between", reported: false, asOf: "08:24" }, known: 4, total: 5 },
    { source: "watch", label: "08:20 from Echo Bridge", tone: "mint", path: [], gaps: [], stops: [], dot: null, known: 0, total: 4 },
  ],
};

test("the diagram's details are read strictly: a wrong type, an index past the rows or too many of anything refuses the whole page", () => {
  assert.equal(readDiagramPage(diagram), diagram);
  const line = diagram.lines[0];
  for (const bad of [null, {}, { ...diagram, kind: "trainrun" }, { ...diagram, state: "busy" }, { ...diagram, at: "now" }, { ...diagram, endMs: t0 - 1 }, { ...diagram, stations: [...diagram.stations, { name: "X", kind: "halt" }] }, { ...diagram, lines: [{ ...line, ride: [[9, t0]] }] }, { ...diagram, lines: [{ ...line, option: 3 }] }, { ...diagram, lines: [{ ...line, extra: 1 }] }, { ...diagram, meets: [{ ...diagram.meets[0], row: 4 }] }, { ...diagram, options: [{ ...diagram.options[0], departs: "8:04" }] }, { ...diagram, stations: Array.from({ length: 15 }, () => ({ name: "A", kind: "stop" })) }, { ...diagram, lines: Array.from({ length: 13 }, () => line) }, { ...diagram, credit: 5 }, { ...diagram, ticks: [{ ms: t0, label: "08:00", x: 1 }] }]) assert.equal(readDiagramPage(bad), null, JSON.stringify(bad).slice(0, 90));
});

test("stations go down the side evenly, time along the plot from left to right; each train is a glowing line in its option's colour, the rest of its run faint", () => {
  assert.equal(xOf(diagram, t0), plot.left);
  assert.equal(xOf(diagram, t0 + 60 * minute), plot.right);
  assert.equal(yOf(4, 0), plot.top);
  assert.equal(yOf(4, 3), plot.bottom);
  assert.equal(yOf(1, 0), Math.round((plot.top + plot.bottom) / 2));
  const view = diagramView(diagram);
  assert.equal(view.state, "ok");
  assert.equal(view.sub, "Alpha Central to Golf Lane, leaving after 08:00 today");
  assert.deepEqual(view.chips, ["Stand-in trains"]);
  assert.deepEqual(view.rows.map((row) => [row.name, row.kind, row.size]), [["Alpha Central", "end", "big"], ["Bravo Junction", "change", "big"], ["Echo Bridge", "change", "big"], ["Golf Lane", "end", "big"]]);
  assert.deepEqual(view.paths.map((one) => one.tone), ["accent", "accent", "mint", "mint"]);
  assert.equal(view.paths[0].ride, `${xOf(diagram, t0 + 4 * minute)},${plot.top} ${xOf(diagram, t0 + 13 * minute)},${yOf(4, 1)}`);
  assert.equal(view.paths[0].rest.length, 1);
  assert.deepEqual(view.paths.map((one) => one.cancelled), [false, false, false, true]);
  assert.equal(view.now, xOf(diagram, t0 + 10 * minute));
  assert.equal(diagramView({ ...diagram, at: t0 + 90 * minute }).now, null, "no now line outside the time shown");
  assert.deepEqual(view.ticks.map((tick) => tick.label), ["08:00", "08:30", "09:00"]);
  assert.ok(view.rows.every((row) => row.y >= plot.top && row.y <= plot.bottom) && plot.bottom < 530, "nothing of the plot reaches down to Jarvis's caption");
});

test("a change is where two lines meet at one station: the wait between them with its minutes, yellow when tight and warm when too short", () => {
  const view = diagramView(diagram);
  assert.deepEqual(view.joins.map((join) => [join.x1, join.x2, join.y, join.label, join.tone]), [[xOf(diagram, t0 + 13 * minute), xOf(diagram, t0 + 20 * minute), yOf(4, 1), "7 min", "accent"], [xOf(diagram, t0 + 52 * minute), xOf(diagram, t0 + 54 * minute), yOf(4, 2), "2 min (too short)", "warm"]]);
  assert.equal(diagramView({ ...diagram, meets: [{ ...diagram.meets[1], ok: true }] }).joins[0].tone, "yellow");
  assert.ok(view.joins[0].labelY < view.joins[0].y && view.joins[1].labelY > view.joins[1].y, "labels of neighbouring options go above and below");
});

test("the legend lists each option with its times, length and changes; the notes say what was left out and that times are as expected now", () => {
  const view = diagramView(diagram);
  assert.deepEqual(view.legend, [{ tone: "accent", text: "08:04 to 08:33 · 29 min · 1 change · fastest" }, { tone: "mint", text: "08:19 to 08:58 · 39 min · 1 change · tight change" }]);
  assert.equal(optionText({ departs: "07:00", arrives: "08:15", minutes: 75, changes: 0, tight: false, gone: true, fastest: false, fewest: false }), "07:00 to 08:15 · 1 h 15 · direct · gone");
  assert.deepEqual(view.notes, ["2 stops between not named, to keep it readable", "1 train drawn from where you get on and off only, to save Realtime Trains reads: the rest fill in shortly", "Times as expected now"]);
  assert.equal(view.credit, "Made-up trains");
  const one = diagramView({ ...diagram, what: "train", mode: "train", time: "08:21", from: "Charlie Parkway", to: "Echo Bridge", options: [], lines: [diagram.lines[0]], meets: [], hidden: 0, endsOnly: 0 });
  assert.equal(one.sub, "The 08:21 from Charlie Parkway to Echo Bridge, today");
  assert.deepEqual(one.legend, [{ tone: "accent", text: "This train (2A34)" }]);
  assert.deepEqual(one.notes, ["Times as expected now"]);
  const many = diagramView({ ...diagram, stations: Array.from({ length: 12 }, (_one, i) => ({ name: `S${i}`, kind: /** @type {"stop"} */ ("stop") })) });
  assert.ok(many.rows.every((row) => row.size === "small"), "smaller names when there are many");
});

test("with nothing put up it says how to ask; a failure says why; neither draws a plot", () => {
  const none = diagramView({ ...diagram, state: "none", what: null, lines: [], meets: [], stations: [], options: [] });
  assert.deepEqual([none.state, none.empty, none.rows.length, none.paths.length], ["none", askHint, 0, 0]);
  const failed = diagramView({ ...diagram, state: "failed", why: "No train leaves there at 08:22", lines: [] });
  assert.deepEqual([failed.state, failed.empty, failed.sub], ["failed", "No train leaves there at 08:22", "Couldn't draw that"]);
  assert.notEqual(diagramView(diagram).key, diagramView({ ...diagram, at: diagram.at + 3000 }).key, "redrawn as time moves");
});

test("the train map's details are read strictly, positions inside the map's range, at most four trains", () => {
  assert.equal(readTrainMapPage(map), map);
  const train = map.trains[0];
  for (const bad of [null, { ...map, kind: "map" }, { ...map, trains: [{ ...train, tone: "pink" }] }, { ...map, trains: [{ ...train, path: [[[200, 55]]] }] }, { ...map, trains: [{ ...train, path: [[[2, 55]]] }] }, { ...map, trains: [{ ...train, dot: { ...train.dot, kind: "flying" } }] }, { ...map, trains: [{ ...train, known: 6 }] }, { ...map, trains: [{ ...train, extra: 1 }] }, { ...map, trains: Array.from({ length: 5 }, () => train) }, { ...map, places: -1 }, { ...map, credit: null }]) assert.equal(readTrainMapPage(bad), null, JSON.stringify(bad).slice(0, 90));
});

test("on the map each train is a line through its stops (gaps past unknown stops faint), its ends labelled, and a yellow dot with its time where it is now", () => {
  const shapes = trainMapShapes(map);
  assert.deepEqual(shapes.lines, [{ kind: "line", path: map.trains[0].path[0], tone: "accent" }, { kind: "line", path: map.trains[0].gaps[0], tone: "accent", fade: 0.3 }]);
  assert.deepEqual(shapes.stops.map((one) => [one.kind, "label" in one ? one.label : null, one.tone]), [["pin", "Charlie Parkway", "soft"], ["pin", null, "accent"], ["pin", "Echo Bridge", "soft"]]);
  assert.deepEqual(shapes.dots, [{ kind: "pin", at: [2.9, 55.25], label: "08:21", tone: "yellow" }]);
  for (const shape of [...shapes.lines, ...shapes.stops, ...shapes.dots]) assert.notEqual(shapeFeature(shape), null);
  const twice = trainMapShapes({ ...map, trains: [map.trains[0], { ...map.trains[1], stops: [{ at: [4.2, 55.5], name: "Echo Bridge", end: true }] }] });
  assert.deepEqual(twice.stops.filter((one) => "label" in one && one.label === "Echo Bridge").length, 1, "a station that ends two trains is named once");
  const waiting = trainMapShapes({ ...map, trains: [{ ...map.trains[0], dot: { at: [2.65, 55.38], kind: "waiting", reported: false, asOf: "08:10" } }] });
  assert.equal(waiting.dots[0].tone, "soft", "a train not moving yet is a soft dot");
});

test("the map's legend names each train, where it is and how sure, and how much of its run has no known place", () => {
  const view = trainMapView(map);
  assert.deepEqual(view.legend, [
    { tone: "accent", text: "The 08:21 from Charlie Parkway", sub: "moving, by the timetable, as of 08:24 · 1 of 5 stops have no known place, so that part isn't drawn" },
    { tone: "mint", text: "Watching the 08:20 from Echo Bridge", sub: "where it runs isn't on the map · 4 of 4 stops have no known place, so that part isn't drawn" },
  ]);
  assert.equal(view.empty, null);
  assert.match(trainMapView({ ...map, trains: [] }).empty ?? "", /No train to draw/);
  assert.equal(trainMapView({ ...map, state: "failed", why: "Couldn't get the train", trains: [] }).empty, "Couldn't get the train");
});

test("both pages are full pages drawn only by their Preact file, read every 3 seconds while open, in Your day, let go when they shut, with tln- classes that clash with nothing and nothing under Jarvis's caption", () => {
  assert.equal(isTrainLinesDrawer({ drawTrainDiagram: () => {}, drawTrainMap: () => {}, forgetTrainLines: () => {} }), true);
  for (const views of [null, {}, { drawTrainDiagram: () => {}, forgetTrainLines: () => {} }, { drawRailRadar: () => {}, forgetRailRadar: () => {} }]) assert.equal(isTrainLinesDrawer(views), false);
  assert.ok(isViewsName("wall-trainlines-view"));
  for (const id of ["traindiagram", "trainmap"]) {
    assert.ok(detailPages.includes(id), id);
    assert.equal(detailEvery(id), 3000, id);
    assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes(id), id);
  }
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /^fullPages\.push\("tln-shown"\);$/m);
  const body = wall.slice(wall.indexOf("function showTrainLines("), wall.indexOf("function showRailRadar("));
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isTrainLinesDrawer\(loaded\)\) loaded\.forgetTrainLines\(byId\("tln-body"\)\);/);
  assert.match(wall, /\|\| linesShown \|\|/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-trainlines\.css">/);
  assert.match(html, /<section id="tln-page" class="tln-page" aria-label="Train lines" hidden>/);
  const css = readFileSync(new URL("./wall-trainlines.css", import.meta.url), "utf8");
  const mine = new Set([...css.matchAll(/\.(tln-[a-z-]+)/g)].map((found) => found[1]));
  const others = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "wall-trainlines.css").map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of mine) assert.ok(!others.includes(`.${name}`), `${name} is used elsewhere`);
  assert.match(css, /\.tln-time \{[^}]*top: 8px;/, "the page's time bar is at the top");
  assert.doesNotMatch(css, /\n\s+bottom: /, "nothing is pinned to the bottom");
  const tops = [...css.matchAll(/\n\.(tln-[a-z-]+) \{[^}]*\n  top: (\d+)px;[^}]*\}/g)].map((found) => [found[1], Number(found[2])]);
  for (const [name, top] of tops) if (Number(top) >= 530) assert.ok(name === "tln-legend" || name === "tln-foot", `${name} sits low`);
  const left = (/** @type {string} */ name) => Number(new RegExp(`\\n\\.${name} \\{[^}]*\\n  left: (\\d+)px;`).exec(css)?.[1]);
  const width = Number(/\n\.tln-legend \{[^}]*\n {2}width: (\d+)px;/.exec(css)?.[1]);
  assert.ok(left("tln-legend") + width <= 390 && left("tln-foot") >= 890, "the low parts stay either side of the caption (x 390 to 890)");
  assert.doesNotMatch(css, /animation: [a-z-]+ [^;]*infinite/, "no endless animation");
});

test("the Preact file draws the header, the plot and legend for the diagram, the frame for the map, and lets the map go when the page shuts or turns to the diagram", async () => {
  const built = await build({ entryPoints: [new URL("./src/wall-trainlines-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", external: ["./geo-map-gl.js"] });
  const views = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  assert.deepEqual([typeof views.drawTrainDiagram, typeof views.drawTrainMap, typeof views.forgetTrainLines], ["function", "function", "function"]);
  const flat = (/** @type {unknown} */ node) => JSON.stringify(node, (key, value) => (key === "__o" || key === "__" ? undefined : value));
  const drawn = flat(views.Diagram({ view: diagramView(diagram) }));
  for (const name of ["tln-head", "tln-sub", "tln-names", "tln-plot", "tln-clip", "tln-ride", "tln-rest", "tln-wait", "tln-meet", "tln-minutes", "tln-now", "tln-legend", "tln-foot", "tln-credit"]) assert.ok(drawn.includes(`"class":"${name}"`) || drawn.includes(`${name}"`) || drawn.includes(`${name} `), name);
  assert.ok(drawn.includes("Bravo Junction") && drawn.includes("7 min"));
  const empty = flat(views.Diagram({ view: diagramView({ ...diagram, state: "none", lines: [] }) }));
  assert.ok(empty.includes("tln-empty") && !empty.includes("tln-plot"));
  const mapped = flat(views.TrainMap({ view: trainMapView(map), status: "drawn" }));
  for (const name of ["tln-frame", "tln-canvas", "tln-legend", "tln-key-sub"]) assert.ok(mapped.includes(name), name);
  const source = readFileSync(new URL("./src/wall-trainlines-view.tsx", import.meta.url), "utf8");
  assert.match(source, /export function drawTrainDiagram\(box: HTMLElement, page: DiagramPage, now\?: number\): void \{\n  forgetMap\(box\);/);
  assert.match(source, /one\.map\.remove\(\);/);
  assert.doesNotMatch(source, /maplibre|pmtiles|setInterval|requestAnimationFrame/, "no map packages and nothing ticking");
});

test("the map leaves its ends' names room to be read on either side, and no more than they need", () => {
  const named = (/** @type {string} */ name, end = true) => trainMapRoom({ ...map, trains: [{ ...map.trains[0], stops: [{ at: [2.65, 55.38], name, end }] }] });
  assert.deepEqual(named("Lakeside"), { top: 48, bottom: 48, left: 108, right: 108 });
  assert.deepEqual(named("Stonebridge Victoria and Exchange"), { top: 48, bottom: 48, left: 244, right: 244 });
  assert.deepEqual(named("Stonebridge Victoria and Exchange", false), { top: 48, bottom: 48, left: 48, right: 48 }, "only the names that are written count");
  assert.ok(1216 - 244 * 2 > 434, "there's still more map than names");
});

test("the map's words say what the dot is only when there's one, and never its colour, since it's only yellow when moving", () => {
  assert.equal(trainMapView(map).note, "Each line joins a train's stops; the dot with its time is the train");
  assert.equal(trainMapView({ ...map, trains: [map.trains[1]] }).note, "Each line joins a train's stops");
});

test("the diagram's now line is where the time is, not where it was when the trains were read, and old times say when they're from", () => {
  const spot = (/** @type {number} */ at) => diagramView(diagram, at).now;
  assert.equal(spot(diagram.at + 3 * minute), xOf(diagram, diagram.at + 3 * minute));
  assert.equal(spot(diagram.endMs + minute), null);
  assert.equal(diagramView(diagram, diagram.at + 4 * minute).notes.at(-1), "Times as expected now");
  assert.equal(diagramView(diagram, diagram.at + 12 * minute).notes.at(-1), "Times as expected at 08:10");
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /drawer\.drawTrainDiagram\(byId\("tln-body"\), diagram, time\);/);
  assert.match(wall, /\$\{Math\.floor\(time \/ 60_000\)\}/, "it's drawn again each minute");
});

test("one train on the diagram says it's a bus, or cancelled, when it is", () => {
  const one = { ...diagram, what: /** @type {"train"} */ ("train"), mode: /** @type {"train"} */ ("train"), time: "08:21", from: "Charlie Parkway", to: "Echo Bridge", options: [], meets: [], lines: [diagram.lines[0]] };
  assert.deepEqual([diagramView({ ...one, bus: true }).sub, diagramView({ ...one, bus: true }).legend[0].text], ["The 08:21 replacement bus from Charlie Parkway to Echo Bridge, today", "This bus (2A34)"]);
  assert.equal(diagramView({ ...one, lines: [{ ...diagram.lines[0], cancelled: true }] }).sub, "The 08:21 from Charlie Parkway to Echo Bridge, today, cancelled");
});

test("three or four trains on the map have their names in two columns, so none runs off the bottom", async () => {
  const built = await build({ entryPoints: [new URL("./src/wall-trainlines-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", external: ["./geo-map-gl.js"] });
  const views = await import(`data:text/javascript;base64,${Buffer.from(`${built.outputFiles[0].text}\n//two`).toString("base64")}`);
  const flat = (/** @type {number} */ count) => JSON.stringify(views.TrainMap({ view: trainMapView({ ...map, trains: Array.from({ length: count }, (_one, i) => ({ ...map.trains[1], label: `08:2${i} from Echo Bridge` })) }), status: "drawn" }), (key, value) => (key === "__o" || key === "__" ? undefined : value));
  assert.ok(!flat(2).includes("tln-many") && flat(3).includes("tln-many") && flat(4).includes("tln-low"));
  const css = readFileSync(new URL("./wall-trainlines.css", import.meta.url), "utf8");
  assert.match(css, /\.tln-legend\.tln-many \{[^}]*grid-template-columns: 350px 344px;[^}]*\}/);
});
