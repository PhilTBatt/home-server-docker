// @ts-check
import { readFileSync } from "node:fs";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;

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
export const devices = await bundled("./src/circuits/gadget-devices.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

/** @param {string} name */
export const onDisk = (name) => readFileSync(new URL(`./circuits/boards/${name}`, import.meta.url), "utf8");

export const pretendHub = `import json
import machine
import socket
import time
SCRIPT = 0x4005800C
VIEWS = [{"title": "Home", "under": "", "used": None}]
SET = {"options": {}, "asks": 0, "script": 0, "last": ""}
def now():
    value = machine.mem32[SCRIPT]
    if 20 <= value < 20 + len(VIEWS):
        SET["script"] = value - 20
    return VIEWS[SET["script"]]
def mine(query, body):
    SET["asks"] += 1
    SET["last"] = query
    found = {"id": "clip-1", "name": "Clip", "kind": "clipon", "parts": PARTS, "options": SET["options"], "version": None}
    if "follow=1" in query:
        found["follow"] = now()
    return 200, found
socket.PRETEND["GET /api/gadgets/mine"] = mine
`;

/**
 * @param {string[]} parts
 * @param {string} [before]
 * @returns {string}
 */
export function program(parts, before = "") {
  return `import secrets\nsecrets.FITTED = [${parts.map((part) => `"${part}"`).join(", ")}]\nPARTS = secrets.FITTED\n${pretendHub}${before}\n${files.gadgetProgram}`;
}

/**
 * @param {string} code
 * @param {{ parts?: string[], screen?: boolean, reply?: number, more?: Record<string, string> }} [more]
 */
export function clipBench(code, more = {}) {
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 8 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const state = { text: "", ended: false, error: /** @type {string | null} */ (null), faults: /** @type {string[]} */ ([]) };
  /** @type {any} */
  let glass = null;
  let taken = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        state.text += event.text;
        for (const screen of event.screens ?? []) glass = screen;
      } else if (event.type === "fault") state.faults.push(event.reason);
      else if (event.type === "ended") {
        state.ended = true;
        if (event.error !== null) state.error = `${event.error.message}\n${event.error.trace}`;
      }
    }
    heard.length = 0;
    taken = 0;
  };
  const sim = files.boardSim;
  const wanted = (more.parts ?? ["follow"]).flatMap((part) => files.partFiles[part]);
  pico.setFiles({ "secrets.py": sim["secrets.py"], "network.py": sim["network.py"], "socket.py": sim["socket.py"], "ssl.py": sim["ssl.py"], "ntptime.py": sim["ntptime.py"], "gadget_link.py": files.boardShared["gadget_link.py"], ...Object.fromEntries(wanted.map((name) => [name, files.boardShared[name]])), ...more.more });
  if (more.screen !== false) pico.setGadgets([{ kind: "oled", id: "oled1", sda: 4, scl: 5, sh1106: false }]);
  pico.setHubReply(more.reply ?? 0);
  pico.run(code);
  const api = {
    state,
    pico,
    /** @param {number} seconds */
    go(seconds) {
      for (let gone = 0; gone < seconds - 1e-9; gone += 0.02) {
        pico.advance(0.02);
        drain();
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.02) api.go(0.02);
      return done();
    },
    /** @param {string | number[]} sent */
    wire(sent) {
      pico.wire(0, typeof sent === "string" ? new TextEncoder().encode(sent) : Uint8Array.from(sent));
    },
    lines: () => state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== ""),
    says: () => api.lines().filter((line) => line.startsWith("small screen: ")).map((line) => line.slice(14)),
    presses: () => files.hubPosts(state.text.replace(/\r/g, "")).map((/** @type {any} */ post) => post.body),
    glass: () => glass,
    picture: () => (glass?.lit ? devices.screenRows(glass.bits).join("\n") : ""),
  };
  return api;
}
