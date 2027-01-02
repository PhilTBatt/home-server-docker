import { idOf } from "./files-making-ids.mjs";
import { createHash } from "node:crypto";
import { firstGo } from "../../hub/src/explainer/first-go.ts";
import { machines } from "../../hub/src/forge/machines.ts";
import { emptyDesign } from "../../hub/src/forge/model.ts";
import { things } from "../../hub/src/forge/shelf.ts";
import { starters as pcs } from "../../hub/src/pc/starters.ts";
import { starters as robots } from "../../hub/src/robots/starters.ts";
import { reactionTimer, trafficLight } from "./files-making-circuits.mjs";
import drives from "./files-making-drives.json" with { type: "json" };
import { pages } from "./files-making-pages.mjs";
import { models } from "./files-making-models.mjs";
import { spoolsOf, workshop } from "./files-making-prints.mjs";
import { drawn, stl } from "./files-making-shapes.mjs";
import walks from "./files-making-walks.json" with { type: "json" };

const dayMs = 86_400_000;
const copy = (value) => JSON.parse(JSON.stringify(value));
const named = (list, id) => {
  const found = list.find((one) => one.id === id);
  if (found === undefined) throw new Error(`The made-up workshop wants ${id}, which the hub no longer has`);
  return found;
};

const machine = (id) => {
  const made = named(machines, id).make();
  return { ...emptyDesign(), parts: made.parts, joints: made.joints, links: made.links, drive: made.drive, back: made.back, ends: made.ends ?? "runs" };
};
const thing = (id) => named(things, id).make();

const designs = [
  ["Planetary gearbox", () => thing("planetary"), 0.2],
  ["Clock escapement", () => thing("escapement"), 2.1],
  ["Pin tumbler lock", () => thing("lock"), 5],
  ["Ratchet spanner", () => thing("spanner"), 14],
  ["Camshaft and valve", () => thing("valve"), 20],
  ["Crank and piston", () => machine("crank"), 27],
];

const ideas = [
  [null, "gears", "Two gears and a handle", "The simplest start: turn the small one and the big one follows, slower."],
  [null, "crank", "A piston that pumps", "Turning becomes sliding, so the toy can push something up and down."],
  [null, "cam", "A nodding head", "An egg-shaped cam lifts a rod, and a head on the rod nods once a turn."],
  [null, "ratchet", "A wheel that only clicks forwards", "The click is half the fun, and it can't be wound the wrong way."],
  [1, "rack", "A drawer that opens itself", "The same gear against a straight rack: one turn slides the drawer out."],
  [2, "slider", "A boat on a wave", "The slide on its own, so a boat can ride along a cut-out sea."],
  [3, "escapement", "A nod that ticks", "A rocking anchor in place of the cam, so it nods in time."],
  [5, "planetary", "A tiny winch in the lid", "Gears inside a ring, slow and strong, for a lid that lifts."],
];

const films = [
  ["planetary", "Inside a planetary gearbox", 3, { steps: [{ parts: ["carrier"], by: [0, 0, 72.4] }, { parts: ["sun"], by: [0, 0, 61.6] }, { parts: ["planet-a"], by: [0, 0, 50.4] }, { parts: ["planet-b"], by: [0, 0, 39.1] }, { parts: ["planet-c"], by: [0, 0, 27.8] }, { parts: ["ring"], by: [0, 0, 16.8] }], together: ["base"] }],
  ["escapement", "What makes a clock tick", 11, { steps: [{ parts: ["escape-wheel"], by: [0, 0, 31.7] }, { parts: ["anchor"], by: [0, 0, 19.2] }], together: ["clock-base"] }],
];

const gadgets = [
  ["Shortcut pad", ["keypad", "oled", "dial"], 1],
  ["Desk air monitor", ["oled", "air", "light"], 8],
  ["Two-dial mixer", ["oled", "dial", "dialtwo"], 19],
  ["Front door watcher", ["door"], 33],
];

function pcBuilds() {
  const prices = { case: 58, board: 72, cpu: 79, cooler: 24, memory: 46, storage: 52, psu: 41, gpu: 138, fan: 7 };
  const build = (id, have) => {
    const made = copy(named(pcs, id).build);
    for (const part of made.parts) if (part.kind === "board") part.facts.biosForCpu = true;
    return { ...made, budget: id === "graphics" ? 55_000 : 40_000, parts: made.parts.map((part, index) => ({ ...part, have: have(index), paid: have(index) === "bought" ? prices[part.kind] * 100 : null })) };
  };
  const ready = build("coding", () => "bought");
  const broken = build("graphics", (index) => (index < 6 ? "bought" : "need"));
  return [["Coding PC", ready, 4], ["PC that won't start", { ...broken, plugs: broken.plugs.filter((plug) => plug.kind !== "pcie") }, 6]];
}

export async function makingFiles({ now, put, load }) {
  const iso = (days) => new Date(now - days * dayMs).toISOString();
  const saved = (name, days, rev) => ({ id: idOf(name), name, rev, changed: iso(days) });
  const byPhone = (name, days, rev) => ({ ...saved(name, days, rev), by: "phone" });
  const [{ starters }, format, { guides }] = await Promise.all([load("circuits/starters.js"), load("gadgetstudio/format.js"), load("guides/guides.js")]);

  const starter = (id) => named(starters, id).circuit;
  const circuits = [
    ["Traffic light", trafficLight(starter("pico-blink").parts[0]), 0.1, 14],
    ["Reaction game", reactionTimer(starter("small-screen"), starter("button-and-led")), 1.3, 22],
    ["Pico blink", starter("pico-blink"), 4, 3],
    ["Rainbow strip", starter("rainbow-strip"), 7, 6],
    ["Pocket weather station", starter("weather-sensor"), 12, 9],
    ["Dimmer", starter("dimmer"), 21, 4],
  ];
  put("/data/circuits.json", { circuits: circuits.map(([name, circuit, days, rev]) => ({ ...byPhone(name, days, rev), circuit })), open: idOf("Traffic light"), lessons: ["loop", "ohm", "breadboard"] });

  const walking = named(guides, "room-box");
  const step = 9;
  put("/data/bench-builds.json", { builds: [{ id: walking.id, title: walking.title, step: walking.steps[step].id, index: step, of: walking.steps.length, at: iso(2.4), circuit: null, coded: true, order: null, wrong: [] }] });

  const builds = pcBuilds();
  put("/data/pc.json", { builds: builds.map(([name, build, days]) => ({ ...byPhone(name, days, 12), build })), open: idOf("Coding PC"), lessons: ["parts", "sockets"] });

  put("/data/forge.json", { designs: designs.map(([name, make, days], index) => ({ ...byPhone(name, days, 5 + index * 3), design: make() })), open: idOf("Planetary gearbox") });
  put("/data/forge-ideas.json", { v: 1, request: "A hand-cranked toy that does something surprising", changed: iso(3.2), nodes: ideas.map(([parent, id, name, why], index) => ({ id: `n${index + 1}`, parent: parent === null ? null : `n${parent}`, name, why, design: machines.some((one) => one.id === id) ? machine(id) : thing(id) })) });

  const walked = walks.runs.map((one) => ({ ...one, base: named(robots, one.starter).robot }));
  const kept = [
    ...walks.robots.map((one) => ({ name: one.name, days: one.days, rev: one.rev, robot: { ...copy(named(robots, one.starter).robot), brain: one.brain } })),
    { name: "Two-wheeler", days: 16, rev: 4, robot: named(robots, "two-wheeler").robot },
    { name: "Ball thrower", days: 24, rev: 7, robot: named(robots, "arm").robot },
  ];
  const robotOf = new Map(kept.map((one) => [one.name, one.robot]));
  put("/data/robots.json", {
    robots: kept.map((one) => ({ ...saved(one.name, one.days, one.rev), robot: one.robot })),
    open: idOf(kept[0].name),
    tries: walks.tries.map((one) => ({ id: idOf(`${one.name} ${one.challenge}`), challenge: one.challenge, who: "evolver", name: one.name, score: one.score, facts: one.facts, at: iso(one.days), robot: robotOf.get(one.name) })),
  });
  for (const one of walked) {
    const id = idOf(one.name);
    put(`/data/robots-runs/${id}.json`, { id, name: one.name, robot: idOf(one.robot), robotName: one.robot, base: one.base, parent: null, state: "done", why: null, until: { gen: one.run.gen, at: null }, started: iso(one.days + 0.02), changed: iso(one.days), perMinute: 24, memory: 180, pinged: null, run: one.run });
  }

  const gadget = ([name, parts, days]) => {
    const made = format.started(name, parts);
    if ("problem" in made) throw new Error(`${name}: ${made.problem}`);
    const sizes = Object.fromEntries(parts.map((id) => [id, Object.fromEntries(format.measures[id].map((one) => [one.size, one.guess]))]));
    return { ...byPhone(name, days, 6), gadget: { ...made.gadget, sizes: { ...sizes, ...made.gadget.sizes } } };
  };
  put("/data/gadget-studio.json", { v: 1, gadgets: gadgets.map(gadget) });
  put("/data/gadget-robots.json", { v: 1, gadgets: [gadget(["Phone rover", ["wheels", "phone"], 13])] });

  put("/data/explainer.json", { v: 1, explanations: films.map(([id, name, days, plan]) => ({ ...byPhone(name, days, 4), explanation: firstGo({ name, design: thing(id), plan, stops: null }) })) });

  const made = models();
  const library = made.map((one) => {
    const id = idOf(one.title);
    const bytes = stl(one.faces);
    const name = `${id}-1.stl`;
    put(`/data/models/files/${name}`, bytes);
    put(`/data/models/pictures/${id}.png`, drawn(one.faces, one.colour));
    return { id, title: one.title, author: null, licence: "Your own", source: null, ref: null, origin: one.design === undefined ? "own" : "designed", added: iso(one.days), remixOf: null, files: [{ name, as: one.file, kind: "stl", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), sliced: false, plates: [] }], picture: "made" };
  });
  put("/data/models/library.json", { models: library });
  put("/data/models/designs.json", { designs: Object.fromEntries(made.filter((one) => one.design !== undefined).map((one) => [idOf(one.title), { design: one.design, request: one.request, remix: null, kept: iso(one.days) }])) });

  const shop = workshop({ now, idOf, models: new Map(library.map((one) => [one.title, one.id])) });
  put("/data/printer/prints.json", { v: 1, minutes: 9_840 + shop.prints.reduce((sum, one) => sum + one.minutes, 0), prints: shop.prints });
  put("/data/workshop-log.json", { v: 1, entries: shop.entries });
  put("/data/workshop-log-marks.json", { v: 1, worked: {}, sent: Object.fromEntries(shop.entries.slice(0, 5).map((one) => [one.id, one.at])) });
  put("/data/print-list.json", { items: shop.wanted });
  put("/data/filament.json", { v: 1, spools: spoolsOf({ now, idOf, prints: shop.prints }), box: { wetSince: null, told: false }, runs: [], uncounted: [] });

  const link = (kind, name, days, id = idOf(name)) => ({ kind, id, name, at: iso(days) });
  const lastPrint = (title) => shop.prints.find((one) => one.title === title)?.id ?? null;
  const project = (name, days, next, notes, links) => ({ id: idOf(name), name, next: next === null ? null : { text: next, at: iso(days) }, notes, made: iso(days + 30), changed: iso(days), links });
  put("/data/projects/making.json", { v: 1, projects: [
    project("A robot that walks", 0.6, "Print the other two legs, then wire the servos to the battery.", "Evolved on the simulator first, so the legs only get printed once.\nTwo servos a leg, eight in all.", [link("robot", "Pip the walker", 6), link("circuit", "Reaction game", 1.3), link("print", "Robot leg", 5, lastPrint("Robot leg"))]),
    project("Desk weather station", 2, "Fit the screen behind the case and check the cable isn't pinched.", "Temperature, damp and air pressure on a little screen by the monitor.", [link("circuit", "Pocket weather station", 12), link("model", "Honeycomb pen pot", 15), link("log", "Weather station on the breadboard", 11, shop.entries.find((one) => one.kind === "build")?.id)]),
    project("Gearbox for the bookshelf", 5, "Print the ring again with a 0.25 mm gap.", "It's only there to be turned by people walking past.", [link("design", "Planetary gearbox", 0.2), link("pc", "Coding PC", 4)]),
  ] });
  put("/data/projects/next.json", {
    "example/home-hub": { text: "Show tomorrow's first event on the night page.", at: iso(0.8) },
    "example/robot": { text: "Make him slow down before he turns, so he stops tipping.", at: iso(3) },
    "example/weather-clock": { text: "Dim the screen after sunset.", at: iso(9) },
  });

  for (const page of pages) {
    put(`/data/canvas/pages/kept.${page.from}.${page.id}.json`, { version: 1, state: "kept", from: page.from, id: page.id, made: iso(page.days + 0.1), keptAt: iso(page.days), key: idOf(page.id, 24), page: { version: 1, kind: "page", id: page.id, title: page.title, from: page.from, showOn: ["wall", "phone"], seconds: 600, private: false, body: { type: page.type, summary: page.summary, messages: [], html: page.html } } });
  }

  put("/data/maze.json", { bestMs: 38_400 });
  for (const { agoMs, head, body } of drives) put(`/data/drive-logs/${head.id}.json`, `${JSON.stringify({ ...head, started: new Date(now - agoMs).toISOString() })}\n${JSON.stringify(body)}\n`);
}
