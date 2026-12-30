import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import { linesOf, look, shownAs } from "./explainer-look.mjs";
import { sheets } from "./explainer-stills.mjs";
import hubFilm from "./explainer/hub.kept.json";
import lockFilm from "./explainer/lock.kept.json";
import { allIn } from "./src/explainer/check.ts";
import { readExplanation } from "./src/explainer/format.ts";
import { basisOf, tan } from "./src/explainer/lens.ts";
import { prepare } from "./src/explainer/prepare.ts";
import { readyMade, readyMades } from "./src/explainer/ready.ts";
import { designFor, packed, unpacked, workedFrom } from "./src/explainer/worked.ts";
import { createEngine } from "./src/forge/engine.ts";
import { engineFile, wasmFile } from "./src/forge/protocol.ts";
import { mostMs, runDesign } from "./src/forge/running.ts";

const most = { bytes: 1024 * 1024, shapesMs: 20_000, runsMs: 60_000, lookMs: 60_000, stillsMs: 30_000, engineBytes: 384 * 1024 * 1024, stillsBytes: 3 * 1024 * 1024, lines: 80, words: 400, goes: 4 };
const share = Math.min(1, Number(process.argv[2]) || 1);
const heavy = {
  shapes: "Making the shapes takes too long: there's too much in them. Use fewer or simpler parts, fewer copies in a row or a ring, and shapes that don't sit so deep inside each other.",
  run: (name) => `Working out '${name}' takes too long. One run gets ${mostMs / 1000} seconds here and all of them together ${most.runsMs / 1000}, and the phone has to work them out again. Use fewer or simpler parts where things touch, fewer sprung or free joints, a shorter drive, fewer runs or a smaller 'fine'.`,
  look: "Looking the film over takes too long: there's too much in it to draw. Use fewer or simpler parts, or fewer moments.",
  room: "Working this film out takes more memory than there is for it. Use fewer or simpler parts, and fewer copies in a row or a ring.",
  cutOff: "The check was held up too many times to finish. Try the same film again.",
  stuck: "The shapes in this film stopped the checker part way. Use simpler shapes, and check that none of them cuts another away to nothing.",
  engine: "The shape engine didn't start, so nothing was checked. The hub's pages may need building again: bash host/hub-build.sh",
};

let full = false;
function finish(answer) {
  process.stdout.write(JSON.stringify(answer), () => process.exit(0));
}

for (const event of ["uncaughtException", "unhandledRejection"]) process.on(event, () => finish({ ok: false, problem: full ? heavy.room : heavy.stuck }));

class TooHeavy extends Error {
  name = "RuntimeError";
}
class HeldUp extends Error {}

const spent = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000 / share;
};
const short = (text) => (text.length > most.words ? `${text.slice(0, most.words - 1)}…` : text);
const first = (all, more) => (all.length > most.lines ? [...all.slice(0, most.lines), more(`And ${all.length - most.lines} more like these.`)] : all);

let budget = { words: "", ends: Infinity };
const start = (words, ms) => {
  budget = { words, ends: spent() + ms };
};
const count = () => {
  if (spent() > budget.ends) throw new TooHeavy(budget.words);
};

let work = () => undefined;
const doing = new Script("globalThis.explainerWork()");
globalThis.explainerWork = () => work();
let go = 0;
function watched(ms, words, asked) {
  const from = spent();
  work = asked;
  try {
    return doing.runInThisContext({ timeout: Math.ceil(ms * share * 2 ** go) });
  } catch (error) {
    if (error?.code !== "ERR_SCRIPT_EXECUTION_TIMEOUT") throw error;
    throw spent() - from < ms / 2 ? new HeldUp() : new TooHeavy(words);
  }
}

const grow = WebAssembly.Memory.prototype.grow;
WebAssembly.Memory.prototype.grow = function (pages) {
  if (this.buffer.byteLength + pages * 65536 > most.engineBytes) {
    full = true;
    throw new RangeError("full");
  }
  return grow.call(this, pages);
};

const others = [hubFilm, lockFilm].flatMap((one) => Object.values(one.runs ?? {}));

async function kit() {
  let wasm;
  try {
    const { default: started } = await import(new URL(engineFile, import.meta.url).href);
    wasm = await started({ wasmBinary: readFileSync(new URL(wasmFile, import.meta.url)), print: () => undefined, printErr: () => undefined });
    wasm.setup();
  } catch {
    throw new TooHeavy(heavy.engine);
  }
  const one = wasm.Manifold.cube([1, 1, 1]);
  const solids = Object.getPrototypeOf(one);
  one.delete();
  const { intersect } = solids;
  solids.intersect = function (other) {
    count();
    return intersect.call(this, other);
  };
  const engine = createEngine(wasm);
  let [shaped, ran] = [0, 0];
  return {
    readExplanation, readyMade, readyMades, designFor, unpacked, workedFrom, basisOf, tan, allIn,
    packed(...asked) {
      const one = packed(...asked);
      others.push(one);
      return one;
    },
    engine: {
      ...engine,
      build(design) {
        const from = spent();
        const built = watched(most.shapesMs, heavy.shapes, () => engine.build(design));
        shaped += spent() - from;
        if (shaped > most.shapesMs) throw new TooHeavy(heavy.shapes);
        return built;
      },
    },
    runDesign(built, design, _clock, fine) {
      const from = spent();
      budget.ends = from + most.runsMs - ran;
      const tape = runDesign(built, design, spent, fine);
      ran += spent() - from;
      if (tape.notes.length > 0) throw new TooHeavy(budget.words);
      return tape;
    },
    async prepare(...asked) {
      start(heavy.shapes, most.shapesMs);
      const ready = await prepare(...asked);
      if ("problem" in ready) return ready;
      start(heavy.look, most.lookMs);
      const { at } = ready.film;
      return { ...ready, film: { ...ready.film, at: (t, frame) => (count(), at(t, frame)) } };
    },
  };
}

function stillsOf(scene) {
  start(heavy.look, most.stillsMs);
  for (const [width, height] of [[640, 315], [480, 236], [320, 158]]) {
    const all = watched(most.stillsMs, heavy.look, () => sheets(scene, 6, width, height));
    if (all.reduce((sum, one) => sum + one.bytes.length, 0) <= most.stillsBytes) return all.map(({ bytes, moments }) => ({ png: bytes.toString("base64"), moments: moments.map(shownAs) }));
  }
  return [];
}

async function answerTo(text) {
  let film;
  try {
    ({ film } = JSON.parse(text));
  } catch {
    return { ok: false, problem: "What came isn't one whole JSON file, so there's no film to check." };
  }
  if (film === undefined) return { ok: false, problem: "There's no 'film' in what came, so there's nothing to check." };
  for (go = 0; go < most.goes; go += 1) {
    try {
      const tools = await kit();
      const done = await look(tools, film, { others }, (words) => {
        const name = /'(.*)'/.exec(words)?.[1] ?? "";
        budget = { words: heavy.run(name), ends: Infinity };
      });
      if ("problem" in done) return { ok: false, problem: short(done.problem) };
      const [notes, wrong] = [true, false].map((asked) => done.found.filter((one) => (one.asked === true) === asked));
      return {
        ok: true,
        seconds: Math.round(done.film.total),
        moments: done.film.beats.length,
        say: first(linesOf(done).map(short), (words) => words),
        wrong: first([...done.missing.map((words) => ({ moment: "", words })), ...wrong].map(({ moment, words }) => ({ moment, words: short(words) })), (words) => ({ moment: "", words })),
        notes: first(notes.map((one) => short(`${one.moment}: ${one.words}`)), (words) => words),
        stills: stillsOf(done.scene),
      };
    } catch (error) {
      if (error instanceof HeldUp) continue;
      return { ok: false, problem: full ? heavy.room : error instanceof TooHeavy ? error.message : heavy.stuck };
    }
  }
  return { ok: false, problem: heavy.cutOff };
}

const parts = [];
let size = 0;
for await (const part of process.stdin) {
  size += part.length;
  if (size > most.bytes) break;
  parts.push(part);
}
finish(size > most.bytes ? { ok: false, problem: "It's too big: an explanation can be 160 KB." } : await answerTo(Buffer.concat(parts).toString("utf8")));
