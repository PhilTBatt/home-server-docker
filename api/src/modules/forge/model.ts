export const designVersion = 1;

export const limits = {
  parts: 40,
  nodes: 300,
  solids: 900,
  depth: 8,
  sizes: 60,
  points: 240,
  joints: 40,
  links: 40,
  phases: 6,
  name: 40,
  expr: 60,
  does: 200,
  note: 400,
  text: 24,
  span: 2000,
  most: 1000,
  least: 0.05,
  count: 200,
  ops: 12,
  jsonBytes: 96 * 1024,
} as const;

export type Num = number | string;
export type Vec = [Num, Num, Num];
export type Axis = "x" | "y" | "z";
export type Colour = "grey" | "white" | "black" | "red" | "orange" | "yellow" | "green" | "blue" | "purple" | "brass" | "steel";
export type Placed = { at?: Vec; turn?: Vec };
export type Box = { kind: "box"; size: Vec; round?: Num };
export type Cylinder = { kind: "cylinder"; r: Num; h: Num; round?: Num };
export type Sphere = { kind: "sphere"; r: Num };
export type Cone = { kind: "cone"; r: Num; top: Num; h: Num };
export type Wedge = { kind: "wedge"; size: Vec };
export type Extrude = { kind: "extrude"; outline: [Num, Num][]; h: Num; round?: Num };
export type Text = { kind: "text"; text: string; size: Num; h: Num };
export type Gear = { kind: "gear"; teeth: number; module: Num; h: Num; bore: Num; inside?: boolean; rim?: Num };
export type Rack = { kind: "rack"; teeth: number; module: Num; h: Num; back: Num };
export type Ratchet = { kind: "ratchet"; teeth: number; r: Num; depth: Num; h: Num; bore: Num };
export type Cam = { kind: "cam"; r: Num; lift: Num; h: Num; bore: Num };
export type Solid = Box | Cylinder | Sphere | Cone | Wedge | Extrude | Text | Gear | Rack | Ratchet | Cam;
export type Group = { kind: "join" | "cut" | "meet"; of: Shape[] };
export type Repeat = { kind: "repeat"; of: Shape; count: number; step: Vec };
export type Ring = { kind: "ring"; of: Shape; count: number; around: Axis; sweep?: Num };
export type Shape = (Solid | Group | Repeat | Ring) & Placed;
export type Part = { id: string; name: string; colour: Colour; at: Vec; turn: Vec; shape: Shape; does: string };
export type Size = { name: string; value: number };
export type Spring = "none" | "less" | "more";
export type Joint = { id: string; part: string; on: string | null; kind: "turn" | "slide" | "fixed"; at: Vec; axis: Axis; min: Num | null; max: Num | null; spring: Spring; free: boolean };
export type RatioLink = { kind: "ratio"; from: string; to: string; ratio: Num; frame: string | null };
export type RodLink = { kind: "rod"; from: { part: string; at: Vec }; to: { part: string; at: Vec }; solve: string; rod: string | null };
export type Link = RatioLink | RodLink;
export type Phase = { joint: string; by: "hand" | "motor"; from: Num; to: Num; rpm: Num };
export type Sure = "mine" | "known" | "guess";
export type Ends = "runs" | "stops";
export type Design = { v: 1; sizes: Size[]; gap: number; parts: Part[]; joints: Joint[]; links: Link[]; drive: Phase[]; back: boolean; ends: Ends; note: string; sure: Sure };

export type Problem = { problem: string };

export const colours: readonly Colour[] = ["grey", "white", "black", "red", "orange", "yellow", "green", "blue", "purple", "brass", "steel"];
export const colourHex: Readonly<Record<Colour, string>> = { grey: "#9aa4b2", white: "#e8ecf2", black: "#30343c", red: "#e0564f", orange: "#f08a3c", yellow: "#e8c547", green: "#58b368", blue: "#4f8fe0", purple: "#9a6ee0", brass: "#c9a44a", steel: "#b9c2cc" };
export const solidKinds: readonly Solid["kind"][] = ["box", "cylinder", "sphere", "cone", "wedge", "extrude", "text", "gear", "rack", "ratchet", "cam"];
export const groupKinds: readonly Group["kind"][] = ["join", "cut", "meet"];
export const axes: readonly Axis[] = ["x", "y", "z"];
export const springs: readonly Spring[] = ["none", "less", "more"];
export const sures: readonly Sure[] = ["mine", "known", "guess"];
export const kindWords: Readonly<Record<Shape["kind"], string>> = { box: "box", cylinder: "cylinder", sphere: "ball", cone: "cone", wedge: "wedge", extrude: "outline", text: "letters", gear: "gear", rack: "rack", ratchet: "ratchet wheel", cam: "cam", join: "joined shape", cut: "cut shape", meet: "overlap", repeat: "row", ring: "ring" };
export const reserved: readonly string[] = ["gap", "min", "max", "pi"];
export const bed = { x: 256, y: 256, z: 256 } as const;

const idPattern = /^[a-z][a-z0-9-]{0,23}$/;
const sizeName = /^[a-z][a-z0-9_]{0,23}$/;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_×-]*$/u;
const wordsPattern = /^[A-Za-z0-9 .,:;'()/%+°×?!&-]*$/u;
const textPattern = /^[A-Z0-9 .:+\-/!?]+$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysOk(value: Record<string, unknown>, needed: readonly string[], optional: readonly string[] = []): boolean {
  const keys = Object.keys(value);
  return needed.every((key) => keys.includes(key)) && keys.every((key) => needed.includes(key) || optional.includes(key));
}

export function readName(value: unknown, most: number = limits.name): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/ {2,}/g, " ");
  return text.length >= 1 && text.length <= most && namePattern.test(text) ? text : null;
}

export function readWords(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s+/g, " ");
  return text.length <= most && wordsPattern.test(text) ? text : null;
}

const inherited: readonly string[] = Object.getOwnPropertyNames(Object.prototype);

export function isId(value: unknown): value is string {
  return typeof value === "string" && idPattern.test(value) && !inherited.includes(value);
}

export function isSizeName(value: unknown): value is string {
  return typeof value === "string" && sizeName.test(value) && !reserved.includes(value) && !inherited.includes(value);
}

type Token = { t: "n"; v: number } | { t: "w"; v: string } | { t: "o"; v: string };

function tokens(text: string): Token[] | null {
  const out: Token[] = [];
  let at = 0;
  while (at < text.length) {
    const rest = text.slice(at);
    const space = /^\s+/.exec(rest);
    if (space !== null) {
      at += space[0].length;
      continue;
    }
    const number = /^(\d+(\.\d+)?|\.\d+)/.exec(rest);
    if (number !== null) {
      out.push({ t: "n", v: Number(number[0]) });
      at += number[0].length;
      continue;
    }
    const word = /^[a-z][a-z0-9_]*/.exec(rest);
    if (word !== null) {
      out.push({ t: "w", v: word[0] });
      at += word[0].length;
      continue;
    }
    const char = rest.charAt(0);
    if (!"+-*/(),".includes(char)) return null;
    out.push({ t: "o", v: char });
    at += 1;
  }
  return out;
}

export type Env = Readonly<Record<string, number>>;

export function evalNum(value: Num, env: Env): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.length < 1 || value.length > limits.expr) return null;
  const list = tokens(value);
  if (list === null || list.length === 0) return null;
  let at = 0;
  let depth = 0;
  const peek = (): Token | undefined => list[at];
  const isOp = (v: string): boolean => {
    const token = peek();
    return token !== undefined && token.t === "o" && token.v === v;
  };
  const primary = (): number | null => {
    const token = peek();
    if (token === undefined) return null;
    at += 1;
    if (token.t === "n") return token.v;
    if (token.t === "o") {
      if (token.v === "-") {
        const inner = primary();
        return inner === null ? null : -inner;
      }
      if (token.v !== "(") return null;
      depth += 1;
      if (depth > 6) return null;
      const inner = sum();
      depth -= 1;
      if (inner === null || !isOp(")")) return null;
      at += 1;
      return inner;
    }
    if (token.v === "min" || token.v === "max") {
      if (!isOp("(")) return null;
      at += 1;
      const first = sum();
      if (first === null || !isOp(",")) return null;
      at += 1;
      const second = sum();
      if (second === null || !isOp(")")) return null;
      at += 1;
      return token.v === "min" ? Math.min(first, second) : Math.max(first, second);
    }
    if (token.v === "pi") return Math.PI;
    const found = env[token.v];
    return found === undefined || !Object.prototype.hasOwnProperty.call(env, token.v) ? null : found;
  };
  const product = (): number | null => {
    let left = primary();
    while (left !== null && (isOp("*") || isOp("/"))) {
      const op = (peek() as Token).v;
      at += 1;
      const right = primary();
      if (right === null || (op === "/" && right === 0)) return null;
      left = op === "*" ? left * right : left / right;
    }
    return left;
  };
  function sum(): number | null {
    let left = product();
    while (left !== null && (isOp("+") || isOp("-"))) {
      const op = (peek() as Token).v;
      at += 1;
      const right = product();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }
  const result = sum();
  return result === null || at !== list.length || !Number.isFinite(result) ? null : result;
}

export function namesIn(value: Num): string[] {
  if (typeof value !== "string") return [];
  return (tokens(value) ?? []).filter((token): token is { t: "w"; v: string } => token.t === "w" && !reserved.includes(token.v)).map((token) => token.v);
}

export function envOf(design: Pick<Design, "sizes" | "gap">): Env {
  const env: Record<string, number> = Object.create(null) as Record<string, number>;
  for (const size of design.sizes) env[size.name] = size.value;
  env.gap = design.gap;
  return env;
}

function readNum(value: unknown): Num | null {
  if (typeof value === "number") return Number.isFinite(value) && Math.abs(value) <= limits.span ? value : null;
  if (typeof value !== "string" || value.length < 1 || value.length > limits.expr) return null;
  return tokens(value) === null ? null : value;
}

function readVec(value: unknown): Vec | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const read = value.map(readNum);
  return read.some((one) => one === null) ? null : (read as Vec);
}

function whole(value: unknown, least: number, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most ? value : null;
}

const numberKeys: Readonly<Record<Solid["kind"], readonly string[]>> = {
  box: [],
  cylinder: ["r", "h"],
  sphere: ["r"],
  cone: ["r", "top", "h"],
  wedge: [],
  extrude: ["h"],
  text: ["size", "h"],
  gear: ["module", "h", "bore"],
  rack: ["module", "h", "back"],
  ratchet: ["r", "depth", "h", "bore"],
  cam: ["r", "lift", "h", "bore"],
};
const optionalNumbers: Readonly<Record<Solid["kind"], readonly string[]>> = { box: ["round"], cylinder: ["round"], sphere: [], cone: [], wedge: [], extrude: ["round"], text: [], gear: ["rim"], rack: [], ratchet: [], cam: [] };
const otherKeys: Readonly<Record<Solid["kind"], readonly string[]>> = { box: ["size"], cylinder: [], sphere: [], cone: [], wedge: ["size"], extrude: ["outline"], text: ["text"], gear: ["teeth"], rack: ["teeth"], ratchet: ["teeth"], cam: [] };
const otherOptional: Readonly<Record<Solid["kind"], readonly string[]>> = { box: [], cylinder: [], sphere: [], cone: [], wedge: [], extrude: [], text: [], gear: ["inside"], rack: [], ratchet: [], cam: [] };
const mayBeZero: readonly string[] = ["bore", "top", "round", "rim", "back", "lift"];

type Count = { nodes: number };

function readShape(value: unknown, depth: number, count: Count): Shape | Problem {
  if (!isObject(value) || typeof value.kind !== "string") return { problem: "A shape needs a kind." };
  count.nodes += 1;
  if (count.nodes > limits.nodes) return { problem: `A design can have at most ${limits.nodes} shapes in it.` };
  if (depth > limits.depth) return { problem: `Shapes can sit at most ${limits.depth} deep inside each other.` };
  const placed: Placed = {};
  if (value.at !== undefined) {
    const at = readVec(value.at);
    if (at === null) return { problem: "A shape's at must be three numbers." };
    placed.at = at;
  }
  if (value.turn !== undefined) {
    const turn = readVec(value.turn);
    if (turn === null) return { problem: "A shape's turn must be three numbers of degrees." };
    placed.turn = turn;
  }
  const kind = value.kind;
  const place = ["at", "turn"];
  if ((groupKinds as readonly string[]).includes(kind)) {
    if (!keysOk(value, ["kind", "of"], place) || !Array.isArray(value.of) || value.of.length < 1 || value.of.length > 40) return { problem: `A ${kind} needs 'of': a list of 1 to 40 shapes.` };
    if (kind === "cut" && value.of.length < 2) return { problem: "A cut needs the shape to cut from and at least one to cut away." };
    const of: Shape[] = [];
    for (const raw of value.of as unknown[]) {
      const read = readShape(raw, depth + 1, count);
      if ("problem" in read) return read;
      of.push(read);
    }
    return { kind: kind as Group["kind"], of, ...placed };
  }
  if (kind === "repeat" || kind === "ring") {
    const needed = kind === "repeat" ? ["kind", "of", "count", "step"] : ["kind", "of", "count", "around"];
    if (!keysOk(value, needed, kind === "ring" ? [...place, "sweep"] : place)) return { problem: kind === "repeat" ? "A row needs of, count and step." : "A ring needs of, count and around." };
    const many = whole(value.count, 1, limits.count);
    if (many === null) return { problem: `A count must be a whole number from 1 to ${limits.count}.` };
    const of = readShape(value.of, depth + 1, count);
    if ("problem" in of) return of;
    if (kind === "repeat") {
      const step = readVec(value.step);
      if (step === null) return { problem: "A row's step must be three numbers." };
      return { kind, of, count: many, step, ...placed };
    }
    if (!(axes as readonly unknown[]).includes(value.around)) return { problem: "A ring goes around x, y or z." };
    const ring: Ring & Placed = { kind, of, count: many, around: value.around as Axis, ...placed };
    if (value.sweep !== undefined) {
      const sweep = readNum(value.sweep);
      if (sweep === null) return { problem: "A ring's sweep must be a number of degrees." };
      ring.sweep = sweep;
    }
    return ring;
  }
  if (!(solidKinds as readonly string[]).includes(kind)) return { problem: /^[a-z]{1,20}$/.test(kind) ? `There's no shape called '${kind}'.` : "There's no shape of that kind." };
  const solid = kind as Solid["kind"];
  if (!keysOk(value, ["kind", ...numberKeys[solid], ...otherKeys[solid]], [...place, ...optionalNumbers[solid], ...otherOptional[solid]])) return { problem: `A ${kindWords[solid]} takes ${[...numberKeys[solid], ...otherKeys[solid]].join(", ")}${optionalNumbers[solid].length > 0 ? ` and may take ${optionalNumbers[solid].join(", ")}` : ""}.` };
  const made: Record<string, unknown> = { kind: solid };
  for (const key of [...numberKeys[solid], ...optionalNumbers[solid]]) {
    if (value[key] === undefined) continue;
    const number = readNum(value[key]);
    if (number === null) return { problem: `A ${kindWords[solid]}'s ${key} must be a number or a sum of sizes.` };
    made[key] = number;
  }
  if (solid === "box" || solid === "wedge") {
    const size = readVec(value.size);
    if (size === null) return { problem: `A ${kindWords[solid]}'s size must be three numbers.` };
    made.size = size;
  }
  if (solid === "extrude") {
    if (!Array.isArray(value.outline) || value.outline.length < 3 || value.outline.length > limits.points) return { problem: `An outline needs 3 to ${limits.points} points.` };
    const outline: [Num, Num][] = [];
    for (const raw of value.outline as unknown[]) {
      if (!Array.isArray(raw) || raw.length !== 2) return { problem: "Each point of an outline is two numbers." };
      const x = readNum(raw[0]);
      const y = readNum(raw[1]);
      if (x === null || y === null) return { problem: "Each point of an outline is two numbers." };
      outline.push([x, y]);
    }
    made.outline = outline;
  }
  if (solid === "text") {
    if (typeof value.text !== "string" || value.text.length < 1 || value.text.length > limits.text || !textPattern.test(value.text)) return { problem: `Letters can be 1 to ${limits.text} capitals, digits, spaces or . : + - / ! ?` };
    made.text = value.text;
  }
  if (solid === "gear" || solid === "rack" || solid === "ratchet") {
    const teeth = whole(value.teeth, solid === "rack" ? 2 : 6, 200);
    if (teeth === null) return { problem: `A ${kindWords[solid]} has a whole number of teeth, ${solid === "rack" ? 2 : 6} to 200.` };
    made.teeth = teeth;
  }
  if (solid === "gear" && value.inside !== undefined) {
    if (typeof value.inside !== "boolean") return { problem: "A gear's inside is true or false." };
    if (value.inside) made.inside = true;
  }
  return { ...(made as Solid), ...placed };
}

function readPart(value: unknown, count: Count): Part | Problem {
  if (!isObject(value) || !keysOk(value, ["id", "name", "colour", "at", "turn", "shape", "does"])) return { problem: "A part has an id, name, colour, at, turn, shape and does." };
  if (!isId(value.id)) return { problem: "A part's id is 1 to 24 small letters, digits or dashes, starting with a letter." };
  const name = readName(value.name);
  if (name === null) return { problem: `A part's name is 1 to ${limits.name} plain letters, digits and spaces.` };
  if (!(colours as readonly unknown[]).includes(value.colour)) return { problem: `A part's colour is one of ${colours.join(", ")}.` };
  const at = readVec(value.at);
  const turn = readVec(value.turn);
  if (at === null || turn === null) return { problem: "A part's at and turn are three numbers each." };
  const does = readWords(value.does, limits.does);
  if (does === null) return { problem: `What a part does is up to ${limits.does} plain characters.` };
  const shape = readShape(value.shape, 1, count);
  if ("problem" in shape) return shape;
  return { id: value.id, name, colour: value.colour as Colour, at, turn, shape, does };
}

function readJoint(value: unknown): Joint | Problem {
  if (!isObject(value) || !keysOk(value, ["id", "part", "on", "kind", "at", "axis", "min", "max", "spring", "free"])) return { problem: "A joint has an id, part, on, kind, at, axis, min, max, spring and free." };
  if (!isId(value.id) || !isId(value.part) || (value.on !== null && !isId(value.on))) return { problem: "A joint's id, part and on are ids." };
  if (value.kind !== "turn" && value.kind !== "slide" && value.kind !== "fixed") return { problem: "A joint turns, slides or is fixed." };
  const at = readVec(value.at);
  if (at === null) return { problem: "A joint's at is three numbers." };
  if (!(axes as readonly unknown[]).includes(value.axis)) return { problem: "A joint's axis is x, y or z." };
  const min = value.min === null ? null : readNum(value.min);
  const max = value.max === null ? null : readNum(value.max);
  if ((value.min !== null && min === null) || (value.max !== null && max === null)) return { problem: "A joint's min and max are numbers or null." };
  if (!(springs as readonly unknown[]).includes(value.spring) || typeof value.free !== "boolean") return { problem: "A joint's spring is none, less or more, and free is true or false." };
  return { id: value.id, part: value.part, on: value.on, kind: value.kind, at, axis: value.axis as Axis, min, max, spring: value.spring as Spring, free: value.free };
}

function readLink(value: unknown): Link | Problem {
  if (!isObject(value)) return { problem: "A link is an object." };
  if (value.kind === "ratio") {
    if (!keysOk(value, ["kind", "from", "to", "ratio", "frame"]) || !isId(value.from) || !isId(value.to) || (value.frame !== null && !isId(value.frame))) return { problem: "A ratio link has from, to, ratio and frame." };
    const ratio = readNum(value.ratio);
    if (ratio === null) return { problem: "A ratio is a number." };
    return { kind: "ratio", from: value.from, to: value.to, ratio, frame: value.frame };
  }
  if (value.kind === "rod") {
    if (!keysOk(value, ["kind", "from", "to", "solve", "rod"]) || !isId(value.solve) || (value.rod !== null && !isId(value.rod))) return { problem: "A rod link has from, to, solve and rod." };
    const ends: { part: string; at: Vec }[] = [];
    for (const end of [value.from, value.to]) {
      if (!isObject(end) || !keysOk(end, ["part", "at"]) || !isId(end.part)) return { problem: "Each end of a rod names a part and a point." };
      const at = readVec(end.at);
      if (at === null) return { problem: "Each end of a rod names a part and a point." };
      ends.push({ part: end.part, at });
    }
    return { kind: "rod", from: ends[0] as { part: string; at: Vec }, to: ends[1] as { part: string; at: Vec }, solve: value.solve, rod: value.rod };
  }
  return { problem: "A link is a ratio or a rod." };
}

function readPhase(value: unknown): Phase | Problem {
  if (!isObject(value) || !keysOk(value, ["joint", "by", "from", "to", "rpm"]) || !isId(value.joint) || (value.by !== "hand" && value.by !== "motor")) return { problem: "A drive step has a joint, by (hand or motor), from, to and rpm." };
  const from = readNum(value.from);
  const to = readNum(value.to);
  const rpm = readNum(value.rpm);
  if (from === null || to === null || rpm === null) return { problem: "A drive step's from, to and rpm are numbers." };
  return { joint: value.joint, by: value.by, from, to, rpm };
}

export function emptyDesign(): Design {
  return { v: 1, sizes: [], gap: 0.3, parts: [], joints: [], links: [], drive: [], back: false, ends: "runs", note: "", sure: "mine" };
}

function eachShape(shape: Shape, visit: (shape: Shape) => void): void {
  visit(shape);
  if (shape.kind === "join" || shape.kind === "cut" || shape.kind === "meet") for (const one of shape.of) eachShape(one, visit);
  else if (shape.kind === "repeat" || shape.kind === "ring") eachShape(shape.of, visit);
}

export function numsOf(shape: Shape): { key: string; value: Num; positive: boolean }[] {
  const out: { key: string; value: Num; positive: boolean }[] = [];
  const record = shape as unknown as Record<string, Num | undefined>;
  if (shape.at !== undefined) shape.at.forEach((value, at) => out.push({ key: `at.${at}`, value, positive: false }));
  if (shape.turn !== undefined) shape.turn.forEach((value, at) => out.push({ key: `turn.${at}`, value, positive: false }));
  if (shape.kind === "box" || shape.kind === "wedge") shape.size.forEach((value, at) => out.push({ key: `size.${at}`, value, positive: true }));
  if (shape.kind === "repeat") shape.step.forEach((value, at) => out.push({ key: `step.${at}`, value, positive: false }));
  if (shape.kind === "ring" && shape.sweep !== undefined) out.push({ key: "sweep", value: shape.sweep, positive: false });
  if (shape.kind === "extrude") shape.outline.forEach((point, at) => point.forEach((value, xy) => out.push({ key: `outline.${at}.${xy}`, value, positive: false })));
  if ((solidKinds as readonly string[]).includes(shape.kind)) {
    const solid = shape.kind as Solid["kind"];
    for (const key of [...numberKeys[solid], ...optionalNumbers[solid]]) {
      const value = record[key];
      if (value !== undefined) out.push({ key, value, positive: !mayBeZero.includes(key) });
    }
  }
  return out;
}

function solidsIn(shape: Shape): number {
  if (shape.kind === "join" || shape.kind === "cut" || shape.kind === "meet") return shape.of.reduce((sum, one) => sum + solidsIn(one), 0);
  if (shape.kind === "repeat" || shape.kind === "ring") return shape.count * solidsIn(shape.of);
  return 1;
}

function shapeProblem(shape: Shape, env: Env, where: string): string | null {
  let found: string | null = null;
  eachShape(shape, (one) => {
    if (found !== null) return;
    for (const number of numsOf(one)) {
      const value = evalNum(number.value, env);
      const word = number.key.split(".")[0] as string;
      if (value === null) {
        const missing = namesIn(number.value).find((name) => env[name] === undefined);
        found = missing !== undefined ? `${where}: there's no size called '${missing}'.` : `${where}: '${String(number.value).slice(0, 30)}' isn't a number or a sum of sizes.`;
        return;
      }
      if (Math.abs(value) > limits.span) found = `${where}: a ${kindWords[one.kind]}'s ${word} of ${Math.round(value)} is past ${limits.span} mm.`;
      else if (number.positive && (value < limits.least || value > limits.most)) found = `${where}: a ${kindWords[one.kind]}'s ${word} has to be from ${limits.least} to ${limits.most} mm, not ${Number(value.toFixed(3))}.`;
      else if (!number.positive && mayBeZero.includes(number.key) && value < 0) found = `${where}: a ${kindWords[one.kind]}'s ${word} can't be less than 0.`;
      if (found !== null) return;
    }
    if (one.kind === "gear") {
      const m = evalNum(one.module, env) ?? 0;
      const bore = evalNum(one.bore, env) ?? 0;
      if (m < 0.3 || m > 10) found = `${where}: a gear's module has to be from 0.3 to 10.`;
      else if (one.inside !== true && bore * 2 >= m * (one.teeth - 2.5)) found = `${where}: the gear's hole is as big as the gear.`;
    }
    if (one.kind === "rack") {
      const m = evalNum(one.module, env) ?? 0;
      if (m < 0.3 || m > 10) found = `${where}: a rack's module has to be from 0.3 to 10.`;
    }
    if (one.kind === "ratchet" && (evalNum(one.depth, env) ?? 0) + (evalNum(one.bore, env) ?? 0) >= (evalNum(one.r, env) ?? 0)) found = `${where}: the ratchet's teeth and hole leave no wheel between them.`;
    if (one.kind === "cam" && (evalNum(one.bore, env) ?? 0) >= (evalNum(one.r, env) ?? 0)) found = `${where}: the cam's hole is as big as the cam.`;
    if (one.kind === "cone" && (evalNum(one.top, env) ?? 0) > limits.most) found = `${where}: the cone's top is too big.`;
  });
  return found;
}

export function designProblem(design: Design): string | null {
  const env = envOf(design);
  const ids = new Set<string>();
  let solids = 0;
  for (const part of design.parts) {
    if (ids.has(part.id)) return `Two parts are both called '${part.id}'.`;
    ids.add(part.id);
    for (const value of [...part.at, ...part.turn]) {
      const number = evalNum(value, env);
      if (number === null || Math.abs(number) > limits.span) return `${part.name}: where it sits has to be numbers within ${limits.span} mm.`;
    }
    const wrong = shapeProblem(part.shape, env, part.name);
    if (wrong !== null) return wrong;
    solids += solidsIn(part.shape);
  }
  if (solids > limits.solids) return `That's ${solids} solids once the rows and rings are counted: a design can have ${limits.solids}.`;
  const jointIds = new Set<string>();
  const moved = new Set<string>();
  const on = new Map<string, string | null>();
  for (const joint of design.joints) {
    if (jointIds.has(joint.id)) return `Two joints are both called '${joint.id}'.`;
    jointIds.add(joint.id);
    if (!ids.has(joint.part)) return `Joint ${joint.id} moves a part that isn't there.`;
    if (joint.on !== null && !ids.has(joint.on)) return `Joint ${joint.id} sits on a part that isn't there.`;
    if (joint.on === joint.part) return `Joint ${joint.id} joins a part to itself.`;
    if (moved.has(joint.part)) return `${joint.part} has two joints moving it: a part can have one.`;
    moved.add(joint.part);
    on.set(joint.part, joint.on);
    for (const value of [...joint.at, ...(joint.min === null ? [] : [joint.min]), ...(joint.max === null ? [] : [joint.max])]) if (evalNum(value, env) === null) return `Joint ${joint.id} has a number that can't be worked out.`;
    if (joint.min !== null && joint.max !== null && (evalNum(joint.min, env) as number) > (evalNum(joint.max, env) as number)) return `Joint ${joint.id}'s least is more than its most.`;
    if (joint.kind === "fixed" && joint.on === null) return `Joint ${joint.id} fixes a part to nothing.`;
  }
  for (const start of on.keys()) {
    let at: string | null | undefined = start;
    for (let steps = 0; at !== null && at !== undefined; steps += 1) {
      if (steps > limits.joints) return `The joints go round in a circle at ${start}.`;
      at = on.get(at);
    }
  }
  for (const link of design.links) {
    if (link.kind === "ratio") {
      if (!jointIds.has(link.from) || !jointIds.has(link.to) || (link.frame !== null && !jointIds.has(link.frame))) return "A link names a joint that isn't there.";
      if (link.from === link.to) return "A link joins a joint to itself.";
      if (evalNum(link.ratio, env) === null) return "A link's ratio can't be worked out.";
    } else {
      if (!jointIds.has(link.solve) || !ids.has(link.from.part) || !ids.has(link.to.part) || (link.rod !== null && !ids.has(link.rod))) return "A rod names a part or joint that isn't there.";
      for (const value of [...link.from.at, ...link.to.at]) if (evalNum(value, env) === null) return "A rod's end can't be worked out.";
    }
  }
  for (const phase of design.drive) {
    if (!jointIds.has(phase.joint)) return "A drive step names a joint that isn't there.";
    const rpm = evalNum(phase.rpm, env);
    if (evalNum(phase.from, env) === null || evalNum(phase.to, env) === null || rpm === null || rpm <= 0 || rpm > 6000) return "A drive step needs a from, a to and a speed from just over 0 to 6000 turns a minute.";
  }
  return null;
}

export function readDesign(value: unknown): { design: Design } | Problem {
  const read = readWhole(value);
  if ("problem" in read) return read;
  return JSON.stringify(read.design).length > limits.jsonBytes ? { problem: `A design can be at most ${limits.jsonBytes / 1024} KB.` } : read;
}

function readWhole(value: unknown): { design: Design } | Problem {
  if (!isObject(value) || !keysOk(value, ["v", "sizes", "gap", "parts", "joints", "links", "drive", "back", "ends", "note", "sure"])) return { problem: "A design has v, sizes, gap, parts, joints, links, drive, back, ends, note and sure." };
  if (value.v !== designVersion) return { problem: `This reads version ${designVersion} designs only.` };
  if (!Array.isArray(value.sizes) || value.sizes.length > limits.sizes) return { problem: `A design can have up to ${limits.sizes} named sizes.` };
  const sizes: Size[] = [];
  for (const raw of value.sizes as unknown[]) {
    if (!isObject(raw) || !keysOk(raw, ["name", "value"]) || !isSizeName(raw.name) || typeof raw.value !== "number" || !Number.isFinite(raw.value) || Math.abs(raw.value) > limits.span) return { problem: "A size has a name (small letters, digits and _) and a number." };
    if (sizes.some((one) => one.name === raw.name)) return { problem: `Two sizes are both called '${raw.name as string}'.` };
    sizes.push({ name: raw.name, value: raw.value });
  }
  if (typeof value.gap !== "number" || !(value.gap >= 0.05 && value.gap <= 2)) return { problem: "The gap for parts printed in place is from 0.05 to 2 mm." };
  if (!Array.isArray(value.parts) || value.parts.length > limits.parts) return { problem: `A design can have up to ${limits.parts} parts.` };
  const count: Count = { nodes: 0 };
  const parts: Part[] = [];
  for (const raw of value.parts as unknown[]) {
    const part = readPart(raw, count);
    if ("problem" in part) return part;
    parts.push(part);
  }
  if (!Array.isArray(value.joints) || value.joints.length > limits.joints) return { problem: `A design can have up to ${limits.joints} joints.` };
  const joints: Joint[] = [];
  for (const raw of value.joints as unknown[]) {
    const joint = readJoint(raw);
    if ("problem" in joint) return joint;
    joints.push(joint);
  }
  if (!Array.isArray(value.links) || value.links.length > limits.links) return { problem: `A design can have up to ${limits.links} links.` };
  const links: Link[] = [];
  for (const raw of value.links as unknown[]) {
    const link = readLink(raw);
    if ("problem" in link) return link;
    links.push(link);
  }
  if (!Array.isArray(value.drive) || value.drive.length > limits.phases) return { problem: `A design can be driven in up to ${limits.phases} steps.` };
  const drive: Phase[] = [];
  for (const raw of value.drive as unknown[]) {
    const phase = readPhase(raw);
    if ("problem" in phase) return phase;
    drive.push(phase);
  }
  if (typeof value.back !== "boolean") return { problem: "back is true or false." };
  if (value.ends !== "runs" && value.ends !== "stops") return { problem: "ends is runs or stops." };
  const note = readWords(value.note, limits.note);
  if (note === null) return { problem: `A design's note is up to ${limits.note} plain characters.` };
  if (!(sures as readonly unknown[]).includes(value.sure)) return { problem: "sure is mine, known or guess." };
  const design: Design = { v: 1, sizes, gap: value.gap, parts, joints, links, drive, back: value.back, ends: value.ends, note, sure: value.sure as Sure };
  const wrong = designProblem(design);
  return wrong === null ? { design } : { problem: wrong };
}

export type Op =
  | { op: "size"; name: string; value: number }
  | { op: "unsize"; name: string }
  | { op: "gap"; value: number }
  | { op: "add"; part: Part }
  | { op: "remove"; id: string }
  | { op: "move"; id: string; at: Vec }
  | { op: "turn"; id: string; turn: Vec }
  | { op: "shape"; id: string; shape: Shape }
  | { op: "set"; id: string; path: number[]; key: string; value: Num }
  | { op: "rename"; id: string; name: string }
  | { op: "colour"; id: string; colour: Colour }
  | { op: "does"; id: string; does: string }
  | { op: "merge"; id: string; other: string; how: "join" | "cut" }
  | { op: "joint"; joint: Joint }
  | { op: "unjoint"; id: string }
  | { op: "link"; link: Link }
  | { op: "unlink"; at: number }
  | { op: "drive"; drive: Phase[]; back: boolean }
  | { op: "ends"; ends: Ends }
  | { op: "note"; note: string; sure: Sure };

export const opNames: readonly Op["op"][] = ["size", "unsize", "gap", "add", "remove", "move", "turn", "shape", "set", "rename", "colour", "does", "merge", "joint", "unjoint", "link", "unlink", "drive", "ends", "note"];

const opKeys: Readonly<Record<Op["op"], readonly string[]>> = {
  size: ["name", "value"],
  unsize: ["name"],
  gap: ["value"],
  add: ["part"],
  remove: ["id"],
  move: ["id", "at"],
  turn: ["id", "turn"],
  shape: ["id", "shape"],
  set: ["id", "path", "key", "value"],
  rename: ["id", "name"],
  colour: ["id", "colour"],
  does: ["id", "does"],
  merge: ["id", "other", "how"],
  joint: ["joint"],
  unjoint: ["id"],
  link: ["link"],
  unlink: ["at"],
  drive: ["drive", "back"],
  ends: ["ends"],
  note: ["note", "sure"],
};

export function readOp(value: unknown): { op: Op } | Problem {
  if (!isObject(value) || typeof value.op !== "string" || !(opNames as readonly string[]).includes(value.op)) return { problem: `A change's op is one of ${opNames.join(", ")}.` };
  const name = value.op as Op["op"];
  if (!keysOk(value, ["op", ...opKeys[name]])) return { problem: `A '${name}' change takes ${opKeys[name].join(", ")}.` };
  const idNeeded = opKeys[name].includes("id");
  if (idNeeded && !isId(value.id)) return { problem: "A change's id is a part's or joint's id." };
  const id = value.id as string;
  switch (name) {
    case "size":
      if (!isSizeName(value.name) || typeof value.value !== "number" || !Number.isFinite(value.value) || Math.abs(value.value) > limits.span) return { problem: "A size change has a name (small letters, digits and _) and a number." };
      return { op: { op: "size", name: value.name, value: value.value } };
    case "unsize":
      return isSizeName(value.name) ? { op: { op: "unsize", name: value.name } } : { problem: "Name the size to take away." };
    case "gap":
      return typeof value.value === "number" && value.value >= 0.05 && value.value <= 2 ? { op: { op: "gap", value: value.value } } : { problem: "The gap is from 0.05 to 2 mm." };
    case "add": {
      const part = readPart(value.part, { nodes: 0 });
      return "problem" in part ? part : { op: { op: "add", part } };
    }
    case "remove":
      return { op: { op: "remove", id } };
    case "move":
    case "turn": {
      const vec = readVec(name === "move" ? value.at : value.turn);
      if (vec === null) return { problem: "That takes three numbers." };
      return { op: name === "move" ? { op: "move", id, at: vec } : { op: "turn", id, turn: vec } };
    }
    case "shape": {
      const shape = readShape(value.shape, 1, { nodes: 0 });
      return "problem" in shape ? shape : { op: { op: "shape", id, shape } };
    }
    case "set": {
      const number = readNum(value.value);
      if (!Array.isArray(value.path) || value.path.length > limits.depth || value.path.some((one) => whole(one, 0, 39) === null) || typeof value.key !== "string" || !/^[a-z]+(\.\d{1,3}){0,2}$/.test(value.key) || number === null) return { problem: "A set change has a path (a list of whole numbers), a key and a number." };
      return { op: { op: "set", id, path: value.path as number[], key: value.key, value: number } };
    }
    case "rename": {
      const read = readName(value.name);
      return read === null ? { problem: `A name is 1 to ${limits.name} plain letters, digits and spaces.` } : { op: { op: "rename", id, name: read } };
    }
    case "colour":
      return (colours as readonly unknown[]).includes(value.colour) ? { op: { op: "colour", id, colour: value.colour as Colour } } : { problem: `A colour is one of ${colours.join(", ")}.` };
    case "does": {
      const does = readWords(value.does, limits.does);
      return does === null ? { problem: `What a part does is up to ${limits.does} plain characters.` } : { op: { op: "does", id, does } };
    }
    case "merge":
      if (!isId(value.other) || (value.how !== "join" && value.how !== "cut")) return { problem: "A merge names the other part and says join or cut." };
      return { op: { op: "merge", id, other: value.other, how: value.how } };
    case "joint": {
      const joint = readJoint(value.joint);
      return "problem" in joint ? joint : { op: { op: "joint", joint } };
    }
    case "unjoint":
      return { op: { op: "unjoint", id } };
    case "link": {
      const link = readLink(value.link);
      return "problem" in link ? link : { op: { op: "link", link } };
    }
    case "unlink": {
      const at = whole(value.at, 0, limits.links - 1);
      return at === null ? { problem: "Say which link by its place in the list." } : { op: { op: "unlink", at } };
    }
    case "drive": {
      if (!Array.isArray(value.drive) || value.drive.length > limits.phases || typeof value.back !== "boolean") return { problem: `A drive is up to ${limits.phases} steps and whether it goes back.` };
      const drive: Phase[] = [];
      for (const raw of value.drive as unknown[]) {
        const phase = readPhase(raw);
        if ("problem" in phase) return phase;
        drive.push(phase);
      }
      return { op: { op: "drive", drive, back: value.back } };
    }
    case "ends":
      return value.ends === "runs" || value.ends === "stops" ? { op: { op: "ends", ends: value.ends } } : { problem: "ends is runs or stops." };
    default: {
      const note = readWords(value.note, limits.note);
      if (note === null || !(sures as readonly unknown[]).includes(value.sure)) return { problem: "A note is plain words, with sure as mine, known or guess." };
      return { op: { op: "note", note, sure: value.sure as Sure } };
    }
  }
}

export function readOps(value: unknown): { ops: Op[] } | Problem {
  if (!Array.isArray(value) || value.length < 1 || value.length > limits.ops) return { problem: `The changes have to be a list of 1 to ${limits.ops}.` };
  const ops: Op[] = [];
  for (const raw of value as unknown[]) {
    const read = readOp(raw);
    if ("problem" in read) return read;
    ops.push(read.op);
  }
  return { ops };
}

export function shapeAt(shape: Shape, path: readonly number[]): Shape | null {
  let at: Shape = shape;
  for (const step of path) {
    if (at.kind === "join" || at.kind === "cut" || at.kind === "meet") {
      const next = at.of[step];
      if (next === undefined) return null;
      at = next;
    } else if ((at.kind === "repeat" || at.kind === "ring") && step === 0) at = at.of;
    else return null;
  }
  return at;
}

function withShapeAt(shape: Shape, path: readonly number[], change: (shape: Shape) => Shape | null): Shape | null {
  if (path.length === 0) return change(shape);
  const [step, ...rest] = path as [number, ...number[]];
  if (shape.kind === "join" || shape.kind === "cut" || shape.kind === "meet") {
    const old = shape.of[step];
    if (old === undefined) return null;
    const next = withShapeAt(old, rest, change);
    return next === null ? null : { ...shape, of: shape.of.map((one, at) => (at === step ? next : one)) };
  }
  if ((shape.kind === "repeat" || shape.kind === "ring") && step === 0) {
    const next = withShapeAt(shape.of, rest, change);
    return next === null ? null : { ...shape, of: next };
  }
  return null;
}

function setKey(shape: Shape, key: string, value: Num): Shape | null {
  const [word, first, second] = key.split(".") as [string, string | undefined, string | undefined];
  const record = shape as unknown as Record<string, unknown>;
  if (first === undefined) {
    if ((solidKinds as readonly string[]).includes(shape.kind)) {
      const solid = shape.kind as Solid["kind"];
      if (numberKeys[solid].includes(word) || optionalNumbers[solid].includes(word)) return { ...record, [word]: value } as unknown as Shape;
    }
    if (shape.kind === "ring" && word === "sweep") return { ...shape, sweep: value };
    return null;
  }
  const index = Number(first);
  if (word === "outline" && shape.kind === "extrude" && second !== undefined) {
    const xy = Number(second);
    if (shape.outline[index] === undefined || xy > 1) return null;
    return { ...shape, outline: shape.outline.map((point, at) => (at === index ? ((xy === 0 ? [value, point[1]] : [point[0], value]) as [Num, Num]) : point)) };
  }
  if (second !== undefined || index > 2) return null;
  const swap = (vec: Vec): Vec => vec.map((one, at) => (at === index ? value : one)) as Vec;
  if (word === "at") return { ...shape, at: swap(shape.at ?? [0, 0, 0]) };
  if (word === "turn") return { ...shape, turn: swap(shape.turn ?? [0, 0, 0]) };
  if (word === "size" && (shape.kind === "box" || shape.kind === "wedge")) return { ...shape, size: swap(shape.size) };
  if (word === "step" && shape.kind === "repeat") return { ...shape, step: swap(shape.step) };
  return null;
}

function amount(value: number): string {
  return String(Number(value.toFixed(2)));
}

function said(value: Num, env: Env): string {
  if (typeof value === "number") return amount(value);
  const worked = evalNum(value, env);
  return worked === null ? value : `${value} (${amount(worked)})`;
}

function numbers(vec: Vec, env: Env): [number, number, number] | null {
  const read = vec.map((one) => evalNum(one, env));
  return read.some((one) => one === null) ? null : (read as [number, number, number]);
}

export function shifted(value: Num, by: number, worth: number): Num {
  if (Math.abs(by) < 1e-9) return value;
  if (typeof value === "number") return Number((value + by).toFixed(4));
  const tail = /^(.*[a-z0-9_)])\s*([+-])\s*(\d+(?:\.\d+)?)$/.exec(value);
  const extra = Number(((tail === null ? 0 : Number(`${tail[2] as string}${tail[3] as string}`)) + by).toFixed(4));
  const sum = `${tail === null ? value : (tail[1] as string)}${extra === 0 ? "" : `${extra < 0 ? "-" : "+"}${Math.abs(extra)}`}`;
  return sum.length > limits.expr ? Number((worth + by).toFixed(4)) : sum;
}

function carried(spot: Vec, was: Vec, is: Vec, env: Env): Vec {
  return spot.map((one, k) => {
    if (one === was[k]) return is[k];
    const here = evalNum(one, env);
    const before = evalNum(was[k] as Num, env);
    const after = evalNum(is[k] as Num, env);
    return here === null || before === null || after === null ? one : shifted(one, after - before, here);
  }) as Vec;
}

function intoFrame(design: Design, into: Part, other: Part): Shape | Problem {
  const env = envOf(design);
  const a = numbers(into.at, env);
  const b = numbers(other.at, env);
  const ta = numbers(into.turn, env);
  const tb = numbers(other.turn, env);
  if (a === null || b === null || ta === null || tb === null) return { problem: "Where those parts sit can't be worked out." };
  if (ta.some((one) => Math.abs(one) > 1e-9)) return { problem: `${into.name} is turned, so straighten it before joining or cutting: set its turn to 0, 0, 0.` };
  const moved: Shape = { kind: "join", of: [other.shape], at: [Number((b[0] - a[0]).toFixed(4)), Number((b[1] - a[1]).toFixed(4)), Number((b[2] - a[2]).toFixed(4))] };
  if (tb.some((one) => Math.abs(one) > 1e-9)) moved.turn = [tb[0], tb[1], tb[2]];
  return moved;
}

type Step = { design: Design; made: string[]; words: string[] };

function applyOne(design: Design, op: Op): Step | Problem {
  const env = envOf(design);
  const part = "id" in op && op.op !== "unjoint" ? design.parts.find((one) => one.id === op.id) : undefined;
  if ("id" in op && op.op !== "unjoint" && part === undefined) return { problem: `There's no part called '${op.id}'.` };
  const swapPart = (next: Part): Design => ({ ...design, parts: design.parts.map((one) => (one.id === next.id ? next : one)) });
  const mine = part as Part;
  const end = (one: RodLink["from"], at: Vec): RodLink["from"] => (one.part === mine.id ? { ...one, at: carried(one.at, mine.at, at, env) } : one);
  switch (op.op) {
    case "size": {
      const old = design.sizes.find((one) => one.name === op.name);
      if (old === undefined && design.sizes.length >= limits.sizes) return { problem: `A design can have up to ${limits.sizes} named sizes.` };
      const sizes = old === undefined ? [...design.sizes, { name: op.name, value: op.value }] : design.sizes.map((one) => (one.name === op.name ? { name: op.name, value: op.value } : one));
      return { design: { ...design, sizes }, made: [], words: [old === undefined ? `Added the size ${op.name} at ${amount(op.value)}.` : `Made ${op.name} ${amount(op.value)}, from ${amount(old.value)}.`] };
    }
    case "unsize":
      if (!design.sizes.some((one) => one.name === op.name)) return { problem: `There's no size called '${op.name}'.` };
      return { design: { ...design, sizes: design.sizes.filter((one) => one.name !== op.name) }, made: [], words: [`Took away the size ${op.name}.`] };
    case "gap":
      return { design: { ...design, gap: op.value }, made: [], words: [`Made the gap for moving parts ${amount(op.value)} mm, from ${amount(design.gap)}.`] };
    case "add":
      if (design.parts.some((one) => one.id === op.part.id)) return { problem: `There's already a part called '${op.part.id}'.` };
      if (design.parts.length >= limits.parts) return { problem: `A design can have up to ${limits.parts} parts.` };
      return { design: { ...design, parts: [...design.parts, op.part] }, made: [op.part.id], words: [`Added ${op.part.name}, a ${kindWords[op.part.shape.kind]}.`] };
    case "remove": {
      const joints = design.joints.filter((joint) => joint.part !== op.id && joint.on !== op.id);
      const gone = new Set(design.joints.filter((joint) => !joints.includes(joint)).map((joint) => joint.id));
      const links = design.links.filter((link) => (link.kind === "ratio" ? !gone.has(link.from) && !gone.has(link.to) && (link.frame === null || !gone.has(link.frame)) : !gone.has(link.solve) && link.from.part !== op.id && link.to.part !== op.id && link.rod !== op.id));
      return { design: { ...design, parts: design.parts.filter((one) => one.id !== op.id), joints, links, drive: design.drive.filter((phase) => !gone.has(phase.joint)) }, made: [], words: [`Took away ${mine.name}${gone.size > 0 ? " and its joints" : ""}.`] };
    }
    case "move":
      return { design: { ...swapPart({ ...mine, at: op.at }), joints: design.joints.map((joint) => (joint.part === mine.id ? { ...joint, at: carried(joint.at, mine.at, op.at, env) } : joint)), links: design.links.map((link) => (link.kind === "rod" ? { ...link, from: end(link.from, op.at), to: end(link.to, op.at) } : link)) }, made: [], words: [`Moved ${mine.name} to ${op.at.map((one) => said(one, env)).join(", ")}.`] };
    case "turn":
      return { design: swapPart({ ...mine, turn: op.turn }), made: [], words: [`Turned ${mine.name} to ${op.turn.map((one) => said(one, env)).join(", ")} degrees.`] };
    case "shape":
      return { design: swapPart({ ...mine, shape: op.shape }), made: [], words: [`Reshaped ${mine.name} as a ${kindWords[op.shape.kind]}.`] };
    case "set": {
      const target = shapeAt(mine.shape, op.path);
      if (target === null) return { problem: `${mine.name} has no shape at that place.` };
      const before = numsOf(target).find((one) => one.key === op.key);
      const shape = withShapeAt(mine.shape, op.path, (one) => setKey(one, op.key, op.value));
      if (shape === null) return { problem: `A ${kindWords[target.kind]} has no '${op.key}' to set.` };
      const word = op.key.split(".")[0] as string;
      return { design: swapPart({ ...mine, shape }), made: [], words: [`Made ${mine.name}'s ${word} ${said(op.value, env)}${before === undefined ? "" : `, from ${said(before.value, env)}`}.`] };
    }
    case "rename":
      return { design: swapPart({ ...mine, name: op.name }), made: [], words: [`Renamed ${mine.name} to ${op.name}.`] };
    case "colour":
      return { design: swapPart({ ...mine, colour: op.colour }), made: [], words: [`Made ${mine.name} ${op.colour}.`] };
    case "does":
      return { design: swapPart({ ...mine, does: op.does }), made: [], words: [`Noted what ${mine.name} does.`] };
    case "merge": {
      const other = design.parts.find((one) => one.id === op.other);
      if (other === undefined || other.id === mine.id) return { problem: `There's no other part called '${op.other}'.` };
      if (design.joints.some((joint) => joint.part === other.id || joint.on === other.id)) return { problem: `${other.name} has a joint, so take the joint away before it's ${op.how === "cut" ? "cut out of" : "joined to"} something.` };
      const moved = intoFrame(design, mine, other);
      if ("problem" in moved) return moved;
      const shape: Shape = mine.shape.kind === op.how && mine.shape.at === undefined && mine.shape.turn === undefined ? { ...mine.shape, of: [...mine.shape.of, moved] } : { kind: op.how, of: [mine.shape, moved] };
      const next = { ...design, parts: design.parts.filter((one) => one.id !== other.id).map((one) => (one.id === mine.id ? { ...mine, shape } : one)) };
      return { design: next, made: [], words: [op.how === "cut" ? `Cut ${other.name} out of ${mine.name}.` : `Joined ${other.name} to ${mine.name}.`] };
    }
    case "joint": {
      const others = design.joints.filter((one) => one.id !== op.joint.id);
      if (others.length >= limits.joints) return { problem: `A design can have up to ${limits.joints} joints.` };
      const moved = design.parts.find((one) => one.id === op.joint.part);
      return { design: { ...design, joints: [...others, op.joint] }, made: [op.joint.id], words: [`${moved?.name ?? op.joint.part} now ${op.joint.kind === "turn" ? "turns" : op.joint.kind === "slide" ? "slides" : "is fixed"} ${op.joint.on === null ? "on the bed" : `on ${design.parts.find((one) => one.id === op.joint.on)?.name ?? op.joint.on}`}.`] };
    }
    case "unjoint": {
      if (!design.joints.some((one) => one.id === op.id)) return { problem: `There's no joint called '${op.id}'.` };
      const links = design.links.filter((link) => (link.kind === "ratio" ? link.from !== op.id && link.to !== op.id && link.frame !== op.id : link.solve !== op.id));
      return { design: { ...design, joints: design.joints.filter((one) => one.id !== op.id), links, drive: design.drive.filter((phase) => phase.joint !== op.id) }, made: [], words: [`Took away the joint ${op.id}.`] };
    }
    case "link":
      if (design.links.length >= limits.links) return { problem: `A design can have up to ${limits.links} links.` };
      return { design: { ...design, links: [...design.links, op.link] }, made: [], words: [op.link.kind === "ratio" ? `Linked ${op.link.from} to ${op.link.to} at ${said(op.link.ratio, env)} to 1.` : `Joined ${op.link.from.part} and ${op.link.to.part} with a rod.`] };
    case "unlink":
      if (design.links[op.at] === undefined) return { problem: "There's no link at that place." };
      return { design: { ...design, links: design.links.filter((_one, at) => at !== op.at) }, made: [], words: ["Took away a link."] };
    case "drive":
      return { design: { ...design, drive: op.drive, back: op.back }, made: [], words: [op.drive.length === 0 ? "Nothing drives it now." : `It's driven in ${op.drive.length} step${op.drive.length === 1 ? "" : "s"}${op.back ? ", there and back" : ""}.`] };
    case "ends":
      return { design: { ...design, ends: op.ends }, made: [], words: [op.ends === "stops" ? "It's meant to stop part way: that's what it's for." : "It's meant to run all the way."] };
    default:
      return { design: { ...design, note: op.note, sure: op.sure }, made: [], words: ["Changed its note."] };
  }
}

export function applyOps(design: Design, ops: readonly Op[]): { design: Design; made: string[]; words: string[] } | Problem {
  const start = readDesign(design);
  if ("problem" in start) return start;
  if (!Array.isArray(ops)) return { problem: "The changes have to be a list." };
  let current = start.design;
  const made: string[] = [];
  const words: string[] = [];
  for (const raw of ops as readonly unknown[]) {
    const read = readOp(raw);
    if ("problem" in read) return read;
    const done = applyOne(current, read.op);
    if ("problem" in done) return done;
    const whole = readDesign(done.design);
    if ("problem" in whole) return whole;
    current = whole.design;
    made.push(...done.made);
    words.push(...done.words);
  }
  return { design: current, made, words };
}

export function freeId(design: Design, stem: string): string {
  const base = stem.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+/, "").replace(/-+$/, "").slice(0, 18) || "part";
  const taken = new Set([...design.parts.map((one) => one.id), ...design.joints.map((one) => one.id)]);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

export function freeName(design: Design, stem: string): string {
  const taken = new Set(design.parts.map((one) => one.name));
  if (!taken.has(stem)) return stem;
  for (let n = 2; ; n += 1) if (!taken.has(`${stem} ${n}`)) return `${stem} ${n}`;
}

export function summary(design: Design): { parts: number; joints: number; moves: boolean } {
  return { parts: design.parts.length, joints: design.joints.length, moves: design.drive.length > 0 };
}
