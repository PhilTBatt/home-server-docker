// @ts-check
import assert from "node:assert/strict";
import { clipBench, program } from "./circuits-clip-bench.js";

export const order = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "up", "down", "left", "right", "menu", "view", "xbox", "share", "LS", "RS"];
const parts = ["wire", "follow"];
const answers = `REPLY = {}
LAST = {}
def pressed(query, body):
    press = json.loads(body)
    found = {"ok": True, "did": None, "said": "", "again": None, "hold": None, "holding": False, "follow": now()}
    found.update(REPLY.get(press["button"] + " " + press["action"], {}))
    return 200, found
socket.PRETEND["POST /api/gadgets/presses"] = pressed
`;
/** @param {Record<string, object>} replies */
export const replying = (replies) => `REPLY.update(json.loads(${JSON.stringify(JSON.stringify(replies)).replaceAll("null", "null")}))\n`;
/** @param {string} [more] */
const code = (more = "") => program(parts, `${answers}${more}`);

/** @param {string} held @returns {string} */
export function line(held) {
  let sum = 0;
  for (const byte of new TextEncoder().encode(held)) sum ^= byte;
  return `${held}*${sum.toString(16).toUpperCase().padStart(2, "0")}\n`;
}

/** @param {any} run */
export const sent = (run) => run.presses().map((/** @type {any} */ one) => `${one.button} ${one.action}`);
/** @param {any} run */
export const states = (run) => run.lines().filter((/** @type {string} */ one) => one.startsWith("the reader: ")).map((/** @type {string} */ one) => one.slice(12));

/** @param {any} run @param {string} held @param {number} seconds */
export function hold(run, held, seconds) {
  for (let gone = 0; gone < seconds - 1e-9; gone += 0.1) {
    run.wire(line(held));
    run.go(0.1);
  }
}

/** @param {string} [more] @param {string} [first] @param {object} [bench] */
export function started(more = "", first = `started\nready\n${line("")}`, bench = {}) {
  const run = clipBench(code(more), { parts, ...bench });
  assert.equal(run.until(() => run.says().at(-1) === "Home |", 8), true, run.state.text);
  run.wire(first);
  run.go(0.4);
  return run;
}

/** @param {any} run */
export function well(run) {
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.state.faults, []);
  assert.equal(run.lines().some((/** @type {string} */ one) => one.includes("stopped:") || one.includes("not started")), false, run.state.text);
}

export const slow = `def stuck():
    if machine.mem32[SCRIPT] == 77:
        time.sleep_ms(SET.get("stuck", 1200))
        print("unstuck")
plain = mine
def mine(query, body):
    stuck()
    return plain(query, body)
socket.PRETEND["GET /api/gadgets/mine"] = mine
`;
