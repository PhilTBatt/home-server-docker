// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled } from "./forge-rig.js";

const { createKeeper } = await bundled("./src/gadget/keeper.ts");
const { createHub } = await bundled("./src/gadget/api.ts");
const mine = { v: 1, name: "Example", board: "auto", first: "vcc", parts: ["oled"], sizes: {}, copies: {} };
const theirs = { ...mine, parts: ["dial"] };

/** @param {(there: any) => void} between */
async function lostFirstReply(between) {
  /** @type {any} */
  let there = null;
  let heard = false;
  const id = "000000a1";
  const answer = (/** @type {string} */ method, /** @type {any} */ body) => {
    if (method === "POST") {
      if (there === null) there = { rev: 1, gadget: body.gadget };
      else if (there.rev === 1 && JSON.stringify(there.gadget) !== JSON.stringify(body.gadget)) there = { rev: 2, gadget: body.gadget };
      if (!heard) return null;
      return { status: 201, json: { id, name: "Example", rev: there.rev } };
    }
    if (body.rev !== there.rev) return { status: 409, json: { error: "It changed", current: { rev: there.rev, gadget: there.gadget } } };
    there = { rev: there.rev + 1, gadget: body.gadget };
    return { status: 200, json: { id, name: "Example", rev: there.rev } };
  };
  const keeper = createKeeper(createHub(async (/** @type {string} */ method, /** @type {string} */ _, /** @type {any} */ body) => answer(method, body)), { id: null, rev: 0, gadget: mine }, () => {}, { wait: () => 1, forget() {} });
  assert.equal(await keeper.kept(), false);
  between(there);
  heard = true;
  return { keeper, there: () => there };
}

test("when the first save's answer is lost and another screen changes it, the change isn't written over", async () => {
  const { keeper, there } = await lostFirstReply((one) => Object.assign(one, { rev: 2, gadget: theirs }));
  assert.equal(await keeper.settle(), false);
  assert.equal(keeper.why(), "stale");
  assert.deepEqual(there().gadget, theirs);
});

test("when only the answer is lost, the next go saves what's here now, once", async () => {
  const { keeper, there } = await lostFirstReply(() => {});
  const next = { ...mine, parts: ["oled", "light"] };
  keeper.change(next);
  assert.equal(await keeper.settle(), true);
  assert.deepEqual(there().gadget, next);
  assert.equal(keeper.doc().rev, there().rev);
});
