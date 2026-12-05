import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import Fastify from "fastify";
import { envelopeSchemaFor, limits, strictValidation } from "./format.js";
import { envelopeProblems, type Envelope } from "./checks.js";
import { refusals } from "./box.js";
import { sandboxPolicy } from "./box-policy.js";

const examples = new URL("../../../../.claude/skills/wall/examples/", import.meta.url);
const kitSource = readFileSync(new URL("circuit-kit.js", examples), "utf8");
const pageHtml = readFileSync(new URL("circuit-led.html", examples), "utf8");

type Node = { tag: string; attrs: Record<string, string | number>; kids: Node[]; text: string | null };
type Point = [number, number];
type Drawn = { kind: string; pins: Record<string, Point>; node: Node };
type Wire = { kind: string; points: Point[]; node: Node };
type Options = { at: Point; turn?: number; label?: string; color?: string; closed?: boolean; polar?: boolean };
type Kit = Record<"resistor" | "led" | "battery" | "switch" | "capacitor" | "transistor" | "ground", (o: Options) => Drawn> & {
  wire(points: Point[], o?: { first?: string; color?: string }): Wire;
  junctions(wires: Wire[]): Drawn[];
  dot(at: Point): Drawn;
  label(at: Point, words: string, o?: Record<string, unknown>): { kind: string; node: Node };
  draw(svg: unknown, ...items: unknown[]): FakeElement[];
};

const kit = runInNewContext(`${kitSource}\ncircuit`, {}) as Kit;
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const symbols = { resistor: ["a", "b"], led: ["a", "k"], battery: ["p", "n"], switch: ["a", "b"], capacitor: ["a", "b"], transistor: ["b", "c", "e"], ground: ["g"] } as const;
const tags = new Set(["g", "path", "circle", "polygon", "text"]);
const invisible = new RegExp("[\\u200B-\\u200F\\u2028\\u2029\\uFEFF\\u00A0]");

function serialise(node: Node): string {
  assert.ok(tags.has(node.tag), `an SVG element the kit draws: ${node.tag}`);
  const attrs = Object.entries(node.attrs).map(([name, value]) => {
    assert.match(name, /^[a-z][a-z-]*$/, name);
    assert.ok(typeof value === "string" || Number.isFinite(value), `${name} is a finite number or a string`);
    assert.doesNotMatch(String(value), /[<>"&]/, name);
    return ` ${name}="${value}"`;
  });
  const inner = (node.text ?? "") + node.kids.map(serialise).join("");
  return `<${node.tag}${attrs.join("")}>${inner}</${node.tag}>`;
}

function wellFormed(svg: string): void {
  const open: string[] = [];
  for (const match of svg.matchAll(/<(\/?)([a-z]+)[^>]*>/g)) {
    if (match[1] === "") open.push(match[2]!);
    else assert.equal(open.pop(), match[2]);
  }
  assert.deepEqual(open, []);
}

function pathPoints(node: Node): Point[] {
  const own: Point[] = node.tag === "path" ? [...String(node.attrs.d).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]) : [];
  return [...own, ...node.kids.flatMap(pathPoints)];
}

function texts(node: Node): string[] {
  return [...(node.text === null ? [] : [node.text]), ...node.kids.flatMap(texts)];
}

type FakeElement = { space: string; tag: string; attrs: Record<string, string>; kids: FakeElement[]; textContent: string; ownerDocument: unknown; setAttribute(name: string, value: string): void; appendChild(kid: FakeElement): FakeElement };

function fakeSvg(): FakeElement {
  const doc = {
    createElementNS(space: string, tag: string): FakeElement {
      const el: FakeElement = { space, tag, attrs: {}, kids: [], textContent: "", ownerDocument: doc, setAttribute: (name, value) => void (el.attrs[name] = value), appendChild: (kid) => (el.kids.push(kid), kid) };
      return el;
    },
  };
  return doc.createElementNS("http://www.w3.org/2000/svg", "svg");
}

test("every symbol in the circuit kit draws well-formed SVG, in all four turns, with its pins exactly where its drawing ends", () => {
  for (const [name, pins] of Object.entries(symbols) as [keyof typeof symbols, readonly string[]][]) {
    for (const turn of [0, 90, 180, 270]) {
      const made = kit[name]({ at: [200, 150], turn, label: "220 Ω" });
      assert.equal(made.kind, name);
      assert.deepEqual(plain(Object.keys(made.pins).sort()), [...pins].sort(), `${name}'s pins`);
      const svg = serialise(made.node);
      wellFormed(svg);
      assert.doesNotMatch(svg, invisible);
      const ends = pathPoints(made.node);
      for (const pin of pins) assert.ok(ends.some(([x, y]) => x === made.pins[pin]![0] && y === made.pins[pin]![1]), `${name} at ${turn}: a stroke reaches pin ${pin}`);
      if (name !== "ground") assert.ok(texts(made.node).includes("220 Ω"), `${name} shows its label`);
    }
  }
});

test("the kit's pins turn with the symbol about its at point, so a turned part still lines up on the grid", () => {
  const flat = kit.resistor({ at: [100, 100] }).pins;
  const down = kit.resistor({ at: [100, 100], turn: 90 }).pins;
  assert.deepEqual(plain([flat.a, flat.b, down.a, down.b]), [[100, 100], [180, 100], [100, 100], [100, 180]]);
  const npn = kit.transistor({ at: [300, 200] }).pins;
  assert.ok(npn.c![1] < npn.b![1] && npn.e![1] > npn.b![1] && npn.c![0] === npn.e![0], "collector up, emitter down, base to the left");
  assert.deepEqual(plain(texts(kit.transistor({ at: [0, 0] }).node).sort()), ["B", "C", "E"]);
  assert.notEqual(serialise(kit.switch({ at: [0, 0] }).node), serialise(kit.switch({ at: [0, 0], closed: true }).node), "a closed switch looks closed");
  assert.ok(serialise(kit.capacitor({ at: [0, 0], polar: true }).node).length > serialise(kit.capacitor({ at: [0, 0] }).node).length, "an electrolytic has its + mark");
});

test("the kit's wire joins pins with horizontal and vertical runs only, and puts dots only where wires join", () => {
  const from = kit.battery({ at: [100, 170], turn: 90 }).pins.p!;
  const to = kit.led({ at: [520, 170], turn: 90 }).pins.a!;
  for (const first of ["h", "v"]) {
    const run = kit.wire([from, to], { first });
    assert.deepEqual(plain([run.points[0], run.points.at(-1)]), plain([from, to]));
    for (let i = 1; i < run.points.length; i++) {
      const [a, b] = [run.points[i - 1]!, run.points[i]!];
      assert.ok((a[0] === b[0]) !== (a[1] === b[1]), `run ${i} is straight across or straight up: ${JSON.stringify([a, b])}`);
    }
    wellFormed(serialise(run.node));
  }
  assert.deepEqual(plain(kit.wire([[0, 0], [50, 0], [100, 0], [100, 40]]).points), [[0, 0], [100, 0], [100, 40]], "no points left in the middle of a straight run");
  const corner = [kit.wire([[0, 0], [50, 0]]), kit.wire([[50, 0], [50, 50]])];
  assert.deepEqual(plain(kit.junctions(corner)), [], "two wires meeting at a corner are one bend, not a junction");
  const tee = [...corner, kit.wire([[25, 0], [25, -30]])];
  assert.deepEqual(plain(kit.junctions(tee).map((dot) => dot.pins.at)), [[25, 0]]);
  const three = [kit.wire([[0, 0], [10, 0]]), kit.wire([[10, 0], [20, 0]]), kit.wire([[10, 0], [10, 10]])];
  assert.deepEqual(plain(kit.junctions(three).map((dot) => dot.pins.at)), [[10, 0]]);
});

test("the kit draws into an svg with SVG elements and text set as text, never markup", () => {
  const svg = fakeSvg();
  const made = kit.draw(svg, kit.led({ at: [0, 0], label: "red LED" }), [kit.wire([[0, 0], [0, 40]]), kit.label([10, 10], "9 V")]);
  assert.equal(made.length, 3);
  assert.equal(svg.kids.length, 3);
  const all = (el: FakeElement): FakeElement[] => [el, ...el.kids.flatMap(all)];
  assert.ok(all(svg).every((el) => el.space === "http://www.w3.org/2000/svg"));
  assert.ok(all(svg).some((el) => el.tag === "text" && el.textContent === "red LED"));
  assert.ok(all(svg).some((el) => el.attrs["data-role"] === "light"), "the LED's glow is there to fade");
});

test("the circuit kit and its example page pass the box's checks, hold no comments, and leave a page plenty of room", async () => {
  for (const banned of [/innerHTML|outerHTML|insertAdjacentHTML|DOMParser|document\s*\.\s*write|\beval\s*\(|new\s+Function|fetch\s*\(|localStorage/, /(^|[^:])\/\/|\/\*/m, invisible]) assert.doesNotMatch(kitSource, banned);
  assert.ok(pageHtml.includes(`<script>\n${kitSource}</script>`), "the example page carries the kit whole and unchanged");
  assert.deepEqual(refusals(pageHtml), []);
  assert.doesNotMatch(pageHtml, invisible);
  assert.ok(Buffer.byteLength(kitSource) * 10 < sandboxPolicy.mostHtmlBytes, "the kit takes under a tenth of a page");
  const app = Fastify({ ajv: { customOptions: strictValidation }, bodyLimit: limits.bodyBytes });
  app.post("/canvas", { schema: { body: envelopeSchemaFor() } }, async (request) => ({ problems: envelopeProblems(request.body as Envelope, Date.parse("2026-12-05T18:00:00Z")) }));
  const envelope = { version: 1, kind: "page", id: "led-needs-a-resistor", title: "An LED needs a resistor", from: "claude-code", showOn: ["wall"], seconds: 300, private: false, body: { type: "lesson", summary: "Close the switch and change the resistor.", messages: ["done"], html: pageHtml } };
  const reply = await app.inject({ method: "POST", url: "/canvas", payload: envelope });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { problems: [] }]);
  await app.close();
});
