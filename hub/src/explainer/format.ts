import { applyOps, isId, readDesign, readOps, type Axis, type Design, type Op } from "../forge/model.js";

export const explanationVersion = 1;

export const most = {
  moments: 40,
  name: 60,
  about: 200,
  title: 40,
  say: 280,
  label: 28,
  labels: 6,
  arrows: 6,
  marks: 12,
  coils: 24,
  trails: 16,
  points: 12,
  faces: 8,
  runs: 6,
  steps: 12,
  ops: 24,
  fine: 4,
  notes: 8,
  note: 300,
  sources: 12,
  seconds: 40,
  least: 2,
  film: 360,
  span: 2000,
  jsonBytes: 160 * 1024,
} as const;

export type V3 = [number, number, number];
export type Axis3 = Axis;
export type Finish = "brass" | "bronze" | "steel" | "dark-steel" | "nickel" | "aluminium" | "plastic" | "print" | "clear" | "rubber" | "wood" | "paint" | "fabric";
export type Surface = { finish: Finish; colour?: string; inside?: Finish; turned?: Axis; brushed?: Axis };
export type Spot = { part: string; at: V3 };
export type Coil = { id: string; name: string; from: Spot; to: Spot; r: number; wire: number; turns: number };
export type Mark = { id: string; name: string; kind: "line"; from: V3; to: V3 } | { id: string; name: string; kind: "ring"; at: V3; across: Axis; r: number };
export type Trail = { id: string; name: string; kind: "sound" | "signal" | "words"; through: V3[]; text?: string };
export type Side = "x-" | "x+" | "y-" | "y+" | "z-" | "z+";
export type Face = { id: string; part: string; side: Side; inset?: number };
export type Picture = "off" | "clock" | "wave" | "weather";
export type Showing = Picture | { words: string; under?: string };
export type Run = { name: string; ops: Op[]; drive?: Design["drive"]; fine?: number };
export type When = [number, number];
export type Riding = { id: string; when?: When };
export type View = { on: string[]; from: [number, number]; fill?: number; shift?: [number, number] };
export type Cut = { across: Axis; at: number; keep: "less" | "more"; whole: string[]; from?: number; when?: When };
export type Running = { name: string; to: number; from?: number; when?: When };
export type Apart = { parts: string[]; by: V3 };
export type Place = "left" | "right" | "above" | "below";
export type Label = { on: string; text: string; at?: V3; say?: string; side?: Place };
export type Arrow = { on: string; at?: V3; push?: V3; turn?: { about: Axis; by: number; r: number; mid?: number }; say?: string; tone?: Tone };
export type Tone = "plain" | "good" | "bad";
export type Shown = { id: string; tone: Tone };
export type Moment = {
  id: string;
  title: string;
  say: string;
  look: "real" | "technical";
  view: View;
  seconds?: number;
  cut?: Cut;
  glass?: string[];
  hide?: string[];
  run?: Running;
  apart?: Apart[];
  light?: string[];
  labels?: Label[];
  arrows?: Arrow[];
  marks?: Shown[];
  trails?: Riding[];
  faces?: Record<string, Showing>;
};
export type From = { ready: string } | { design: Design; model?: string };
export type Link = { title: string; url: string };
export type Explanation = {
  v: 1;
  name: string;
  about: string;
  scale: number;
  stage: "bench" | "none";
  from: From;
  surfaces: Record<string, Surface>;
  coils: Coil[];
  marks: Mark[];
  trails: Trail[];
  faces: Face[];
  runs: Run[];
  moments: Moment[];
  notes: string[];
  sources: Link[];
};
export type Problem = { problem: string };

export const finishes: readonly Finish[] = ["brass", "bronze", "steel", "dark-steel", "nickel", "aluminium", "plastic", "print", "clear", "rubber", "wood", "paint", "fabric"];
export const pictures: readonly Picture[] = ["off", "clock", "wave", "weather"];
export const sides: readonly Side[] = ["x-", "x+", "y-", "y+", "z-", "z+"];
const axes: readonly Axis[] = ["x", "y", "z"];

const wordsPattern = /^[\p{L}\p{N} .,:;'’"“”()/%+°×?!&–-]*$/u;
const colourPattern = /^#[0-9a-f]{6}$/;
const modelPattern = /^[a-z0-9][a-z0-9-]{0,39}$/;
const urlPattern = /^https:\/\/[a-z0-9.-]+\/[^\s"<>]{0,300}$/i;

class Wrong extends Error {}

const wrong = (words: string): never => {
  throw new Wrong(words);
};

type Loose = Record<string, unknown>;

function thing(value: unknown, where: string, needed: readonly string[], more: readonly string[] = []): Loose {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return wrong(`${where} has to be a set of named values in curly brackets.`);
  for (const key of needed) if (!Object.hasOwn(value, key)) wrong(`${where} is missing '${key}'.`);
  for (const key of Object.keys(value)) if (!needed.includes(key) && !more.includes(key)) wrong(`${where} has '${key.slice(0, 24)}', which isn't something it can have. It can have ${[...needed, ...more].join(", ")}.`);
  return value as Loose;
}

function list(value: unknown, where: string, least: number, limit: number): unknown[] {
  if (!Array.isArray(value)) return wrong(`${where} has to be a list in square brackets.`);
  if (value.length < least) wrong(`${where} needs at least ${least}.`);
  if (value.length > limit) wrong(`${where} has ${value.length}: the most is ${limit}.`);
  return value;
}

function words(value: unknown, where: string, least: number, limit: number): string {
  if (typeof value !== "string") return wrong(`${where} has to be words in quotes.`);
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length < least) wrong(`${where} is empty.`);
  if (text.length > limit) wrong(`${where} is ${text.length} characters long: the most is ${limit}.`);
  const odd = [...text].find((one) => !wordsPattern.test(one));
  if (odd !== undefined) wrong(`${where} has '${odd}' in it, which can't be used.`);
  return text;
}

function number(value: unknown, where: string, low: number, high: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return wrong(`${where} has to be a number.`);
  if (value < low || value > high) wrong(`${where} is ${value}: it has to be from ${low} to ${high}.`);
  return value;
}

const said = (value: unknown): string => (typeof value === "string" ? value : (JSON.stringify(value) ?? "nothing")).slice(0, 24);

function pick<T extends string>(value: unknown, where: string, from: readonly T[]): T {
  const found = from.find((one) => one === value);
  return found ?? wrong(`${where} is '${said(value)}': it has to be one of ${from.join(", ")}.`);
}

function id(value: unknown, where: string): string {
  return isId(value) ? value : wrong(`${where} needs an id of small letters, digits and dashes, starting with a letter, 24 at most.`);
}

function v3(value: unknown, where: string): V3 {
  const all = list(value, where, 3, 3);
  return all.map((one, k) => number(one, `${where}, number ${k + 1}`, -most.span, most.span)) as V3;
}

function when(value: unknown, where: string): When {
  const all = list(value, where, 2, 2);
  const from = number(all[0], where, 0, 1);
  const to = number(all[1], where, 0, 1);
  if (to <= from) wrong(`${where} has to end after it starts.`);
  return [from, to];
}

export function readSource(value: unknown): From {
  if (typeof value === "object" && value !== null && Object.hasOwn(value, "ready")) {
    const given = thing(value, "'from'", ["ready"]);
    return { ready: id(given.ready, "'from'") };
  }
  const given = thing(value, "'from'", ["design"], ["model"]);
  const read = readDesign(given.design);
  if ("problem" in read) return wrong(`The design: ${read.problem}`);
  if (given.model === undefined) return { design: read.design };
  return typeof given.model === "string" && modelPattern.test(given.model) ? { design: read.design, model: given.model } : wrong("'from' names a model that isn't one of the library's.");
}

export function designWith(design: Design, ops: readonly Op[]): { design: Design } | Problem {
  if (ops.length === 0) return { design };
  const done = applyOps(design, ops as Op[]);
  return "problem" in done ? { problem: done.problem } : { design: done.design };
}

export const lead = 0.4;
export const tail = 0.55;

const pauseAfter = (char: string): number => (char === "." || char === "?" || char === "!" ? 6 : char === "," || char === ";" || char === ":" ? 3.4 : 0);

export function weigh(text: string): number {
  let sum = 0;
  for (const char of text) sum += 1 + pauseAfter(char);
  return sum;
}

export function guessSeconds(text: string): number {
  return text === "" ? 0 : Math.round((0.25 + weigh(text) / 17.2) * 100) / 100;
}

function readRun(value: unknown, at: number, design: Design): Run {
  const where = `Run ${at + 1}`;
  const given = thing(value, where, ["name"], ["ops", "drive", "fine"]);
  const name = id(given.name, where);
  const ops: Op[] = [];
  if (given.ops !== undefined && !(Array.isArray(given.ops) && given.ops.length === 0)) {
    const read = readOps(given.ops);
    if ("problem" in read) return wrong(`Run '${name}': ${read.problem}`);
    ops.push(...read.ops);
  }
  const changed = designWith(design, ops);
  if ("problem" in changed) return wrong(`Run '${name}': ${changed.problem}`);
  const before = design.parts.map((one) => one.id);
  const added = changed.design.parts.find((one) => !before.includes(one.id));
  if (added !== undefined) wrong(`Run '${name}' adds the part '${added.id}', which wouldn't be drawn: put it in the design from the start, and 'hide' it where it isn't wanted.`);
  let drive: Design["drive"] | undefined;
  if (given.drive !== undefined) {
    const read = readDesign({ ...changed.design, drive: given.drive });
    if ("problem" in read) return wrong(`Run '${name}': ${read.problem}`);
    drive = read.design.drive;
  }
  if ((drive ?? changed.design.drive).length === 0) return wrong(`Run '${name}' has nothing to drive: give it a 'drive', or a design that has one.`);
  const fine = given.fine === undefined ? 1 : number(given.fine, `Run '${name}': 'fine'`, 1, most.fine);
  if (!Number.isInteger(fine)) wrong(`Run '${name}': 'fine' is a whole number, from 1 to ${most.fine}.`);
  return { name, ops, ...(drive === undefined ? {} : { drive }), ...(fine === 1 ? {} : { fine }) };
}

type Known = { parts: readonly string[]; things: readonly string[]; points: readonly string[]; marks: readonly Mark[]; trails: readonly Trail[]; faces: readonly Face[]; runs: readonly Run[]; design: Design };

function readMoment(value: unknown, at: number, known: Known): Moment {
  const loose = typeof value === "object" && value !== null ? (value as Loose) : {};
  const named = typeof loose.title === "string" ? `, '${loose.title.slice(0, most.title)}'` : "";
  const where = `Moment ${at + 1}${named}`;
  const given = thing(value, where, ["id", "title", "say", "look", "view"], ["seconds", "cut", "glass", "hide", "run", "apart", "light", "labels", "arrows", "marks", "trails", "faces"]);
  const partsIn = (from: unknown, what: string, limit = known.things.length, choices = known.things): string[] => {
    const all = list(from, `${where}: ${what}`, 0, Math.max(1, limit)).map((one) => {
      if (typeof one !== "string" || !choices.includes(one)) return wrong(`${where}: ${what} names '${said(one)}', and there's nothing called that. There's ${choices.slice(0, 30).join(", ")}.`);
      return one;
    });
    return [...new Set(all)];
  };
  if (typeof given.say === "string" && given.say.trim() !== "" && !/[\p{L}\p{N}]/u.test(given.say)) wrong(`${where}: what's said has no words in it. Leave it empty for a quiet moment.`);
  const out: Moment = { id: id(given.id, where), title: words(given.title, `${where}: its title`, 1, most.title), say: words(given.say, `${where}: what's said`, 0, most.say), look: pick(given.look, `${where}: 'look'`, ["real", "technical"] as const), view: { on: [], from: [0, 0] } };

  const view = thing(given.view, `${where}: 'view'`, ["on", "from"], ["fill", "shift"]);
  const turn = list(view.from, `${where}: where it's seen from`, 2, 2);
  out.view = { on: partsIn(view.on, "'view'", known.points.length + 1, ["everything", ...known.points]), from: [number(turn[0], `${where}: how far round it's seen from`, -720, 720), number(turn[1], `${where}: how high it's seen from`, -10, 89)] };
  if (out.view.on.length === 0) wrong(`${where}: 'view' has to name at least one part to look at.`);
  if (view.fill !== undefined) out.view.fill = number(view.fill, `${where}: how much of the picture it fills`, 0.1, 3);
  if (view.shift !== undefined) {
    const shift = list(view.shift, `${where}: 'shift'`, 2, 2);
    out.view.shift = [number(shift[0], `${where}: 'shift'`, -0.5, 0.5), number(shift[1], `${where}: 'shift'`, -0.5, 0.5)];
  }
  if (given.seconds !== undefined) out.seconds = number(given.seconds, `${where}: how long it lasts`, most.least, most.seconds);
  if (given.cut !== undefined) {
    const cut = thing(given.cut, `${where}: 'cut'`, ["across", "at", "keep"], ["whole", "from", "when"]);
    out.cut = { across: pick(cut.across, `${where}: 'cut' across`, axes), at: number(cut.at, `${where}: where it's cut`, -most.span, most.span), keep: pick(cut.keep, `${where}: which side of the cut is kept`, ["less", "more"] as const), whole: cut.whole === undefined ? [] : partsIn(cut.whole, "what isn't cut") };
    if (cut.from !== undefined) out.cut.from = number(cut.from, `${where}: where the cut sweeps from`, -most.span, most.span);
    if (cut.when !== undefined) out.cut.when = when(cut.when, `${where}: when the cut sweeps`);
  }
  if (given.glass !== undefined) out.glass = partsIn(given.glass, "'glass'");
  if (given.hide !== undefined) out.hide = partsIn(given.hide, "'hide'");
  if (given.light !== undefined) out.light = partsIn(given.light, "'light'");
  if (given.run !== undefined) {
    const run = thing(given.run, `${where}: 'run'`, ["name", "to"], ["from", "when"]);
    const found = known.runs.find((one) => one.name === run.name) ?? wrong(`${where}: there's no run called '${said(run.name)}'. There's ${known.runs.map((one) => one.name).join(", ") || "none"}.`);
    const phases = (found.drive ?? known.design.drive).length;
    out.run = { name: found.name, to: number(run.to, `${where}: how far it runs`, 0, phases) };
    if (run.from !== undefined) out.run.from = number(run.from, `${where}: where it runs from`, 0, phases);
    if (run.when !== undefined) out.run.when = when(run.when, `${where}: when it runs`);
  }
  if (given.apart !== undefined) {
    out.apart = list(given.apart, `${where}: 'apart'`, 0, most.steps * 2).map((one, k) => {
      const step = thing(one, `${where}: step ${k + 1} of 'apart'`, ["parts", "by"]);
      return { parts: partsIn(step.parts, `step ${k + 1} of 'apart'`, known.parts.length, known.parts), by: v3(step.by, `${where}: how far step ${k + 1} of 'apart' goes`) };
    });
  }
  const spot = (from: Loose, what: string): { on: string; at?: V3 } => {
    if (typeof from.on !== "string" || !known.points.includes(from.on)) return wrong(`${where}: ${what} is on '${said(from.on)}', and there's nothing called that. There's ${known.points.slice(0, 40).join(", ")}.`);
    return { on: from.on, ...(from.at === undefined ? {} : { at: v3(from.at, `${where}: where ${what} points`) }) };
  };
  const cue = (from: Loose, what: string): { say?: string } => {
    if (from.say === undefined) return {};
    const text = words(from.say, `${where}: the words ${what} waits for`, 1, 60);
    return out.say.toLowerCase().includes(text.toLowerCase()) ? { say: text } : wrong(`${where}: ${what} waits for '${text}', and that isn't said in this moment.`);
  };
  if (given.labels !== undefined) {
    out.labels = list(given.labels, `${where}: 'labels'`, 0, most.labels).map((one, k) => {
      const label = thing(one, `${where}: label ${k + 1}`, ["on", "text"], ["at", "say", "side"]);
      return { ...spot(label, `label ${k + 1}`), text: words(label.text, `${where}: label ${k + 1}`, 1, most.label), ...cue(label, `label ${k + 1}`), ...(label.side === undefined ? {} : { side: pick(label.side, `${where}: which side label ${k + 1} goes`, ["left", "right", "above", "below"] as const) }) };
    });
  }
  if (given.arrows !== undefined) {
    out.arrows = list(given.arrows, `${where}: 'arrows'`, 0, most.arrows).map((one, k) => {
      const what = `arrow ${k + 1}`;
      const arrow = thing(one, `${where}: ${what}`, ["on"], ["at", "push", "turn", "say", "tone"]);
      if ((arrow.push === undefined) === (arrow.turn === undefined)) wrong(`${where}: ${what} needs either 'push' or 'turn', and not both.`);
      const base = { ...spot(arrow, what), ...cue(arrow, what), ...(arrow.tone === undefined ? {} : { tone: pick(arrow.tone, `${where}: ${what}'s tone`, ["plain", "good", "bad"] as const) }) };
      if (arrow.push !== undefined) return { ...base, push: v3(arrow.push, `${where}: which way ${what} pushes`) };
      const spin = thing(arrow.turn, `${where}: how ${what} turns`, ["about", "by", "r"], ["mid"]);
      return { ...base, turn: { about: pick(spin.about, `${where}: what ${what} turns about`, axes), by: number(spin.by, `${where}: how far ${what} turns`, -340, 340), r: number(spin.r, `${where}: how wide ${what} is`, 0.1, most.span), ...(spin.mid === undefined ? {} : { mid: number(spin.mid, `${where}: where the middle of ${what} is`, -360, 360) }) } };
    });
  }
  const chosen = (from: unknown, what: string, all: readonly { id: string }[]): string[] => partsIn(from, what, all.length, all.map((one) => one.id));
  if (given.marks !== undefined) {
    out.marks = list(given.marks, `${where}: 'marks'`, 0, most.marks).map((one, k): Shown => {
      const mark = typeof one === "string" ? { id: one } : thing(one, `${where}: mark ${k + 1}`, ["id"], ["tone"]);
      const [found] = chosen([mark.id], "'marks'", known.marks);
      return { id: found as string, tone: "tone" in mark && mark.tone !== undefined ? pick(mark.tone, `${where}: mark ${k + 1}'s tone`, ["plain", "good", "bad"] as const) : "plain" };
    });
  }
  if (given.trails !== undefined) {
    out.trails = list(given.trails, `${where}: 'trails'`, 0, most.trails).map((one, k): Riding => {
      const trail = typeof one === "string" ? { id: one } : thing(one, `${where}: trail ${k + 1}`, ["id"], ["when"]);
      const [found] = chosen([trail.id], "'trails'", known.trails);
      return { id: found as string, ...(trail.when === undefined ? {} : { when: when(trail.when, `${where}: when trail ${k + 1} is there`) }) };
    });
    idsOnce(out.trails.map((one) => one.id), `${where}: trails`);
  }
  if (given.faces !== undefined) {
    const faces = thing(given.faces, `${where}: 'faces'`, [], known.faces.map((one) => one.id));
    out.faces = Object.fromEntries(Object.entries(faces).map(([key, shown]): [string, Showing] => {
      const what = `${where}: what's on ${key}`;
      if (typeof shown !== "object") return [key, pick(shown, what, pictures)];
      const one = thing(shown, what, ["words"], ["under"]);
      return [key, { words: words(one.words, what, 1, 90), ...(one.under === undefined ? {} : { under: words(one.under, `${what}, underneath,`, 1, 60) }) }];
    }));
  }
  return out;
}

export function idsOnce(ids: readonly string[], what: string): void {
  const seen = new Set<string>();
  for (const one of ids) {
    if (seen.has(one)) wrong(`Two ${what} are both called '${one}'.`);
    seen.add(one);
  }
}

export type Ready = (id: string) => Design | null;

export function readExplanation(value: unknown, ready: Ready = () => null): { explanation: Explanation; design: Design } | Problem {
  try {
    if (JSON.stringify(value ?? null).length > most.jsonBytes) wrong(`It's too big: an explanation can be ${most.jsonBytes / 1024} KB.`);
    const given = thing(value, "An explanation", ["v", "name", "from", "moments"], ["about", "scale", "stage", "surfaces", "coils", "marks", "trails", "faces", "runs", "notes", "sources"]);
    if (given.v !== explanationVersion) wrong(`It says it's version ${said(given.v)}: this studio reads version ${explanationVersion}.`);
    const from = readSource(given.from);
    const design = "design" in from ? from.design : (ready(from.ready) ?? wrong(`There's no ready-made thing called '${from.ready}'.`));
    const parts = design.parts.map((one) => one.id);
    const partOf = (one: unknown, where: string): string => (typeof one === "string" && parts.includes(one) ? one : wrong(`${where} is on '${said(one)}', and there's no part called that. There's ${parts.join(", ")}.`));
    const many = (key: string): unknown => given[key] ?? [];

    const surfaces: Record<string, Surface> = {};
    for (const [key, raw] of Object.entries(thing(given.surfaces ?? {}, "'surfaces'", [], [...parts, ...(Array.isArray(given.coils) ? given.coils : []).map((one) => said((one as Loose | null)?.id))]))) {
      const where = `The surface of ${key}`;
      const one = thing(raw, where, ["finish"], ["colour", "inside", "turned", "brushed"]);
      surfaces[key] = { finish: pick(one.finish, where, finishes) };
      if (one.colour !== undefined) surfaces[key].colour = typeof one.colour === "string" && colourPattern.test(one.colour) ? one.colour : wrong(`${where} has a colour that isn't like #c9a44a.`);
      if (one.inside !== undefined) surfaces[key].inside = pick(one.inside, `${where}, inside,`, finishes);
      if (one.turned !== undefined) surfaces[key].turned = pick(one.turned, `${where}, turned about,`, axes);
      if (one.brushed !== undefined) surfaces[key].brushed = pick(one.brushed, `${where}, brushed along,`, axes);
    }
    const coils = list(many("coils"), "'coils'", 0, most.coils).map((raw, k): Coil => {
      const where = `Coil ${k + 1}`;
      const one = thing(raw, where, ["id", "name", "from", "to", "r", "wire", "turns"]);
      const end = (value: unknown, which: string): Spot => {
        const spot = thing(value, `${where}'s ${which}`, ["part", "at"]);
        return { part: partOf(spot.part, `${where}'s ${which}`), at: v3(spot.at, `${where}'s ${which}`) };
      };
      const coil: Coil = { id: id(one.id, where), name: words(one.name, `${where}'s name`, 1, most.title), from: end(one.from, "from"), to: end(one.to, "to"), r: number(one.r, `${where}'s r`, 0.05, 500), wire: number(one.wire, `${where}'s wire`, 0.02, 100), turns: number(one.turns, `${where}'s turns`, 1, 60) };
      if (coil.wire >= coil.r) wrong(`${where}'s wire is as thick as the coil.`);
      return coil;
    });
    const marks = list(many("marks"), "'marks'", 0, most.marks).map((raw, k): Mark => {
      const where = `Mark ${k + 1}`;
      const kind = pick((raw as Loose | null)?.kind, `${where}'s kind`, ["line", "ring"] as const);
      if (kind === "line") {
        const one = thing(raw, where, ["id", "name", "kind", "from", "to"]);
        return { id: id(one.id, where), name: words(one.name, `${where}'s name`, 1, most.title), kind, from: v3(one.from, `${where}'s from`), to: v3(one.to, `${where}'s to`) };
      }
      const one = thing(raw, where, ["id", "name", "kind", "at", "across", "r"]);
      return { id: id(one.id, where), name: words(one.name, `${where}'s name`, 1, most.title), kind, at: v3(one.at, `${where}'s at`), across: pick(one.across, `${where}'s across`, axes), r: number(one.r, `${where}'s r`, 0.05, most.span) };
    });
    const trails = list(many("trails"), "'trails'", 0, most.trails).map((raw, k): Trail => {
      const where = `Trail ${k + 1}`;
      const one = thing(raw, where, ["id", "name", "kind", "through"], ["text"]);
      return { id: id(one.id, where), name: words(one.name, `${where}'s name`, 1, most.title), kind: pick(one.kind, `${where}'s kind`, ["sound", "signal", "words"] as const), through: list(one.through, `${where}'s points`, 2, most.points).map((point) => v3(point, `${where}'s points`)), ...(one.text === undefined ? {} : { text: words(one.text, `${where}'s text`, 1, 40) }) };
    });
    const faces = list(many("faces"), "'faces'", 0, most.faces).map((raw, k): Face => {
      const where = `Face ${k + 1}`;
      const one = thing(raw, where, ["id", "part", "side"], ["inset"]);
      return { id: id(one.id, where), part: partOf(one.part, where), side: pick(one.side, `${where}'s side`, sides), ...(one.inset === undefined ? {} : { inset: number(one.inset, `${where}'s inset`, 0, 500) }) };
    });
    const drafts = list(many("runs"), "'runs'", 0, most.runs);
    const changes = drafts.reduce<number>((sum, raw) => sum + (typeof raw === "object" && raw !== null && Array.isArray((raw as Loose).ops) ? ((raw as Loose).ops as unknown[]).length : 0), 0);
    if (changes > most.ops) wrong(`The runs have ${changes} 'ops' between them: the most is ${most.ops}.`);
    const runs = drafts.map((raw, k) => readRun(raw, k, design));
    idsOnce([...parts, ...coils.map((one) => one.id), ...marks.map((one) => one.id), ...trails.map((one) => one.id), ...faces.map((one) => one.id)], "things");
    idsOnce(runs.map((one) => one.name), "runs");
    const things = [...parts, ...coils.map((one) => one.id)];
    const known: Known = { parts, things, points: [...things, ...marks.map((one) => one.id), ...trails.map((one) => one.id)], marks, trails, faces, runs, design };
    const moments = list(given.moments, "'moments'", 1, most.moments).map((raw, k) => readMoment(raw, k, known));
    idsOnce(moments.map((one) => one.id), "moments");
    const long = moments.reduce((sum, one) => sum + Math.max(one.seconds ?? 0, one.say === "" ? 0 : lead + guessSeconds(one.say) + tail, most.least), 0);
    if (long > most.film) wrong(`It's about ${Math.round(long / 6) / 10} minutes long: the most is ${most.film / 60}.`);
    const explanation: Explanation = {
      v: 1,
      name: words(given.name, "Its name", 1, most.name),
      about: words(given.about ?? "", "What it's about", 0, most.about),
      scale: number(given.scale ?? 1, "'scale'", 0.01, 1000),
      stage: pick(given.stage ?? "bench", "'stage'", ["bench", "none"] as const),
      from,
      surfaces,
      coils,
      marks,
      trails,
      faces,
      runs,
      moments,
      notes: list(many("notes"), "'notes'", 0, most.notes).map((one, k) => words(one, `Note ${k + 1}`, 1, most.note)),
      sources: list(many("sources"), "'sources'", 0, most.sources).map((raw, k): Link => {
        const one = thing(raw, `Source ${k + 1}`, ["title", "url"]);
        return { title: words(one.title, `Source ${k + 1}`, 1, 120), url: typeof one.url === "string" && urlPattern.test(one.url) ? one.url : wrong(`Source ${k + 1} needs a full https address.`) };
      }),
    };
    return { explanation, design };
  } catch (error) {
    if (error instanceof Wrong) return { problem: error.message };
    throw error;
  }
}
