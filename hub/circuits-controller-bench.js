// @ts-check
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { readyPico } from "./circuits-kept-pico.js";

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/boards/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

export const engine = await bundled("./src/circuits/pico-engine.ts");
export const files = await bundled("./src/circuits/board-files.ts");
export const lessons = await bundled("./src/circuits/lessons.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
export const keys = { up: 2, down: 18, left: 16, right: 20, press: 3, a: 15, b: 17, x: 19, y: 21 };

/** @param {string} name */
export const onDisk = (name) => readFileSync(new URL(name, folder), "utf8");

/** @param {string} [code] @param {{ reply?: number, given?: Record<string, string>, down?: (keyof typeof keys)[] }} [extra] */
export function bench(code = lessons.controllerCode, extra = {}) {
  /** @type {any[]} */
  const heard = [];
  /** @type {any[]} */
  const pins = [];
  const pico = readyPico(engine, { bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  heard.length = 0;
  const state = { text: "", error: /** @type {string | null} */ (null), time: 0, sent: /** @type {{ at: number, button: string, action: string, ago: number, n: number }[]} */ ([]) };
  let counted = 0;
  pico.setFiles({ ...files.boardFilesFor(code), ...extra.given });
  pico.setHubReply(extra.reply ?? 0);
  pico.run(code);
  const api = {
    state,
    pico,
    pins,
    /** @param {number} seconds */
    go(seconds) {
      for (let gone = 0; gone < seconds - 1e-9; gone += 0.02) {
        pico.advance(0.02);
        for (const event of heard.splice(0)) {
          if (event.type === "frame") {
            state.time = event.time;
            for (const pin of event.pins) pins[pin.gpio] = pin;
            state.text += event.text;
            const posts = files.hubPosts(state.text.slice(0, state.text.lastIndexOf("\n") + 1).replace(/\r/g, ""));
            for (; counted < posts.length; counted += 1) state.sent.push({ at: event.time * 1000, .../** @type {any} */ (posts[counted].body) });
          } else if (event.type === "ended" && event.error !== null) state.error = event.error.message;
        }
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.1) api.go(0.1);
      return done();
    },
    /** @param {keyof typeof keys} key @param {number} seconds */
    hold(key, seconds) {
      pico.setInput(keys[key], 0);
      api.go(seconds);
      pico.setInput(keys[key], 1);
      api.go(0.2);
    },
    lines() {
      return state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
    },
    screen() {
      const drawn = api.lines().filter((line) => line.startsWith("screen: "));
      return (drawn[drawn.length - 1] ?? "").slice(8);
    },
    /** @param {number} from */
    actions(from = 0) {
      return state.sent.slice(from).map((one) => `${one.button} ${one.action}`);
    },
  };
  for (const [name, gpio] of Object.entries(keys)) pico.setInput(gpio, extra.down?.some((one) => one === name) ? 0 : 1);
  return api;
}

/** @param {ReturnType<typeof bench>} run @param {keyof typeof keys} key @param {number} seconds @param {(at: number) => 0 | 1} level */
export function rough(run, key, seconds, level) {
  for (let ms = 0; ms < seconds * 1000; ms += 1) {
    run.pico.setInput(keys[key], level(ms / 1000));
    run.pico.advance(0.001);
  }
  run.go(0.02);
}
