// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { codeOf, faceOf, followMs, heldName, isApply, needsChrome, packed, pairMostMs, pairRun, unpacked } from "./patches-apply.js";
import { pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const path = "/api/roadmap/apply";
const waiting = /** @type {any} */ (pageReplies()["/api/roadmap/waiting"]);
const off = /** @type {import("./patches-apply.js").Apply} */ (pageReplies()[path]);
const key = new Uint8Array(91).fill(7);
const code = await codeOf(key.buffer);
const now = Date.parse("2026-12-14T08:05:00Z");
const until = "2026-12-14T09:00:00Z";
const on = { ...off, paired: "2026-12-10T08:00:00Z", code };
const ask = { kind: "test", text: "Home Hub patches\ntest\nabc\n", until, zips: ["batch-see-zips.zip"], sent: /** @type {string[]} */ ([]), numbers: null, names: [], left: [], built: [], outside: [], data: 0 };
const putIn = { ...ask, kind: "put in", text: "Home Hub patches\nput in\ndef\n", zips: [], numbers: /** @type {[number, number]} */ ([1260, 1261]), names: ["see-zips"], left: ["heating-page: clashes"], outside: ["host/runner.sh"], data: 1 };
const doing = { what: "test", stage: "testing", line: "Step 2 of 9: the API's tests, usually about 6 minutes. About 14 minutes left.", since: "2026-12-14T08:01:00Z" };
const last = { what: "test", how: "in", at: "2026-12-14T08:04:00Z", numbers: /** @type {[number, number]} */ ([1260, 1261]), names: ["see-zips"], todo: ["sudo install a b"], said: ["Done"] };
const here = { ready: 1, can: true, code, asked: false, went: true, now };

/** @param {{ view?: unknown, more?: Record<string, unknown>, held?: string | null, at?: number, refuses?: boolean }} [given] */
async function inbox({ view = on, more = {}, held = code, at = 0, refuses = false } = {}) {
  /** @type {any[]} */
  const made = [];
  const kept = new Map(held === null ? [] : [[heldName, JSON.stringify({ id: packed(new Uint8Array([1, 2, 250])), code: held, at })]]);
  const credentials = {
    get: async (/** @type {any} */ asked) => {
      made.push(asked.publicKey);
      if (refuses) throw new DOMException("no", "NotAllowedError");
      return { response: { clientDataJSON: new Uint8Array([1]).buffer, authenticatorData: new Uint8Array([2]).buffer, signature: new Uint8Array([3]).buffer } };
    },
    create: async (/** @type {any} */ asked) => (made.push(asked.publicKey), { rawId: new Uint8Array([9]).buffer, response: { getPublicKey: () => key.buffer } }),
  };
  const page = await openPage({
    hash: "#jarvis/inbox",
    features: { phoneInbox: true },
    replies: { ...pageReplies(), [path]: view, ...more },
    around: { navigator: { vibrate: () => true, credentials }, PublicKeyCredential: class {}, localStorage: { getItem: (/** @type {string} */ name) => kept.get(name) ?? null, setItem: (/** @type {string} */ name, /** @type {string} */ value) => void kept.set(name, value), removeItem: (/** @type {string} */ name) => void kept.delete(name) } },
  });
  return { page, made, kept };
}
/** @param {any} page @param {() => boolean} there */
async function soon(page, there) {
  for (let turn = 0; turn < 500 && !there(); turn += 1) {
    await new Promise((done) => setImmediate(done));
    await page.settle();
  }
  assert.ok(there(), "it never got there");
}
const sent = (/** @type {any} */ page) => page.asks.filter((/** @type {any} */ one) => one.method === "POST" && one.path.startsWith(path)).map((/** @type {any} */ one) => one.path.slice(path.length + 1));

test("what the phone offers follows from what the server says: set up, put in, test, say yes, or wait", () => {
  const go = (/** @type {any} */ view, more = {}) => {
    const face = faceOf(view, { ...here, ...more });
    return [face.go, face.does];
  };
  assert.deepEqual(go(off), ["Set up my fingerprint", "pair"]);
  assert.deepEqual(go(off, { ready: 0 }), ["", ""]);
  assert.deepEqual(go({ ...off, able: false }), ["", ""]);
  assert.deepEqual(go(on), ["Put them in", "offer"]);
  assert.deepEqual(go(on, { ready: 0 }), ["", ""]);
  assert.deepEqual(go({ ...on, ask }), ["Test them", "sign"]);
  assert.deepEqual(go({ ...on, ask: { ...ask, kind: "finish" } }), ["Finish it", "sign"]);
  assert.deepEqual(go({ ...on, doing }), ["", ""]);
  assert.deepEqual(go({ ...on, doing, ask: putIn }), ["Put them in", "sign"]);
  assert.deepEqual(go({ ...on, doing, ask: { ...putIn, kind: "take out" } }), ["Take them out", "sign"]);
  assert.deepEqual(go({ ...on, doing, quiet: true }), ["Look again", "offer"]);
  for (const view of [on, { ...on, ask }, { ...on, doing, ask: putIn }]) {
    assert.ok(!["offer", "sign"].includes(go(view, { code: "aaaa bbbb cccc" })[1]), "another phone's key can't ask or answer");
    assert.deepEqual(go(view, { can: false }), ["", ""]);
  }
  assert.equal(faceOf(on, { ...here, can: false }).line, needsChrome);
});

test("before his yes he sees the numbers, what's in, what's left out, and what reaches outside the containers", () => {
  const face = faceOf({ ...on, doing, ask: putIn }, here);
  assert.equal(face.title, "1260 to 1261 passed the tests");
  assert.deepEqual(face.list, ["In: see-zips", "Left out: heating-page: clashes", "1 change to how saved data is written, which taking out can't put back", "Runs outside the containers: host/runner.sh"]);
  assert.deepEqual([face.not, face.line], ["Not now", "Nothing has changed yet. Waiting until 09:00."]);
});

test("a zip Claude sent here by itself is marked before both yeses, with who it says it's from", () => {
  const from = ["batch-see-zips.zip, which says it's from the zips chat"];
  const marked = "Sent here by Claude: batch-see-zips.zip, which says it's from the zips chat";
  assert.deepEqual(faceOf({ ...on, ask: { ...ask, sent: from } }, here).list, [marked]);
  assert.deepEqual(faceOf({ ...on, doing, ask: { ...putIn, sent: from } }, here).list.slice(0, 2), ["In: see-zips", marked]);
  assert.deepEqual(faceOf({ ...on, ask }, here).list, []);
});

test("afterwards it says how it ended, what's left to do on the server, and why if it stopped", () => {
  const done = faceOf({ ...on, last }, { ...here, ready: 0 });
  assert.deepEqual([done.title, done.line, done.runs, done.undo, done.said], ["1260 to 1261 went in at 08:04", "Left to do on the server, in ~/docker:", ["sudo install a b"], true, []]);
  const stopped = faceOf({ ...on, last: { ...last, how: "stopped", todo: [], said: ["A test failed"] } }, here);
  assert.deepEqual([stopped.title, stopped.line, stopped.said], ["The run stopped at 08:04, and nothing changed", "What it printed says why.", ["A test failed"]]);
  assert.equal(faceOf({ ...on, last: { ...last, how: "no", todo: [] } }, here).title, "");
  assert.match(faceOf({ ...on, last: { ...last, how: "late", todo: [] } }, here).title, /No answer/);
  assert.equal(faceOf({ ...on, last: { ...last, what: "undo", how: "out", todo: [] } }, here).title, "1260 to 1261 came out at 08:04");
});

test("the ending is told by how it ended: put back, half done, in without Jarvis, or nothing to do", () => {
  const told = (/** @type {string} */ how, more = {}) => faceOf({ ...on, last: { ...last, how, todo: [], ...more } }, { ...here, ready: 0 });
  assert.match(told("put back").title, /^1260 to 1261 went in and came back out/);
  assert.deepEqual([told("in without jarvis", { todo: ["sudo install a b"] }).title, told("in without jarvis", { todo: ["sudo install a b"] }).line], ["1260 to 1261 went in at 08:04", "Jarvis didn't start again. What it printed says why. Left to do on the server, in ~/docker:"]);
  assert.match(told("out without jarvis").title, /came out/);
  assert.equal(told("nothing").title, "There was nothing to do");
  assert.deepEqual(told("half").said, ["Done"]);
});

test("a run that never finished can always be carried on with, with nothing waiting too, and nothing else is offered", () => {
  const face = faceOf({ ...on, unfinished: true, last: { ...last, how: "half" } }, { ...here, ready: 0 });
  assert.deepEqual([face.title, face.go, face.does, face.undo], ["The last run never finished", "Carry on with it", "offer", false]);
});

test("putting them in checks what's waiting, then the fingerprint signs exactly the server's words", async () => {
  const { page, made } = await inbox({ more: { [`POST ${path}/offer`]: { ...on, ask }, [`POST ${path}/proof`]: { ...on, doing } } });
  assert.equal(page.text("patches-go"), "Put them in");
  await page.click(page.byId("patches-go"));
  assert.deepEqual([sent(page), page.text("patches-go"), made.length], [["offer"], "Test them", 0]);
  await page.click(page.byId("patches-go"));
  await soon(page, () => page.text("patches-apply-title") === "Testing them on a copy");
  assert.deepEqual(sent(page), ["offer", "proof"]);
  const wanted = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ask.text)));
  assert.deepEqual([...new Uint8Array(made[0].challenge)], [...wanted]);
  assert.deepEqual([made[0].rpId, made[0].userVerification, [...made[0].allowCredentials[0].id]], ["hub.home", "required", [1, 2, 250]]);
  assert.deepEqual(page.asks.find((/** @type {any} */ one) => one.path === `${path}/proof`)?.body, { client: "AQ", authenticator: "Ag", signature: "Aw" });
  assert.equal(page.text("patches-apply-title"), "Testing them on a copy");
  assert.equal(page.byId("patches-go").hidden, true);
});

test("a run is followed by itself to the question, and Not now needs no fingerprint", async () => {
  const { page, made } = await inbox({ view: { ...on, doing }, more: { [`POST ${path}/no`]: { ...on, last: { ...last, how: "no", todo: [] } } } });
  assert.equal(page.text("patches-apply-line"), doing.line);
  page.replies[path] = { ...on, doing: { ...doing, stage: "asking" }, ask: putIn };
  await page.pass(followMs + 10);
  assert.equal(page.text("patches-apply-title"), "1260 to 1261 passed the tests");
  await page.click(page.byId("patches-not"));
  assert.deepEqual([sent(page), made.length, page.text("patches-go")], [["no"], 0, "Put them in"]);
});

test("a fingerprint that's turned away sends nothing, and a no from the server is said in its words", async () => {
  const { page } = await inbox({ view: { ...on, ask }, refuses: true });
  await page.click(page.byId("patches-go"));
  await soon(page, () => page.text("patches-apply-status") !== "Waiting for your fingerprint");
  assert.deepEqual([sent(page), page.text("patches-apply-status")], [[], "No fingerprint, so nothing was done."]);
  const old = await inbox({ more: { [`POST ${path}/offer`]: replied(409, { error: "The server's runner is from before this." }) } });
  await old.page.click(old.page.byId("patches-go"));
  assert.match(old.page.text("patches-apply-status"), /runner is from before this/);
});

test("setting up makes a key that stays on the phone, sends only its public half, and shows the code to compare on the server", async () => {
  const { page, made, kept } = await inbox({ view: off, held: null, more: { [`POST ${path}/pair`]: { sent: true } } });
  assert.equal(page.text("patches-go"), "Set up my fingerprint");
  await page.click(page.byId("patches-go"));
  await soon(page, () => page.text("patches-apply-title") === `This phone's code is ${code}`);
  assert.deepEqual(page.asks.find((/** @type {any} */ one) => one.path === `${path}/pair`)?.body, { key: packed(key) });
  assert.deepEqual([made[0].rp.id, made[0].authenticatorSelection.userVerification, made[0].authenticatorSelection.authenticatorAttachment, made[0].pubKeyCredParams], ["hub.home", "required", "platform", [{ type: "public-key", alg: -7 }]]);
  assert.equal(JSON.parse(kept.get(heldName) ?? "{}").code, code);
  assert.equal(page.text("patches-apply-title"), `This phone's code is ${code}`);
  assert.equal(page.text("patches-apply-runs"), pairRun);
  page.replies[path] = on;
  await page.pass(followMs + 10);
  assert.equal(page.text("patches-go"), "Put them in", "once the server says yes, it's ready without opening the page again");
  assert.equal(faceOf(off, { ...here, code, asked: false }).go, "Set up my fingerprint", "a code nobody confirmed in time can be made again");
  assert.ok(pairMostMs >= 10 * 60_000);
});

test("taking the last ones out is asked from the fold of what went in, and answered with a fingerprint", async () => {
  const { page } = await inbox({ more: { [`POST ${path}/undo`]: { ...on, doing: { ...doing, what: "undo", line: null } } } });
  assert.equal(page.byId("patches-undo").hidden, false);
  await page.click(page.byId("patches-undo"));
  assert.deepEqual([sent(page), page.text("patches-apply-title"), page.byId("patches-undo").hidden], [["undo"], "Looking at what would come out", true]);
});

test("in a lockdown or for guests there's no button at all", async () => {
  for (const reply of [replied(423, { error: "locked" }), { guest: true }]) {
    const { page } = await inbox({ view: reply, more: { "/api/roadmap/waiting": reply } });
    assert.deepEqual([page.byId("patches-apply").hidden, page.shown("patches-go"), page.shown("patches-undo")], [true, false, false]);
  }
});

test("the server's reply is taken as it is, and anything odd in it is refused whole", () => {
  for (const good of [off, on, { ...on, ask: putIn, doing, last }]) assert.ok(isApply(good));
  for (const bad of [null, {}, { ...on, quiet: "no" }, { ...on, code: 4 }, { ...on, ask: { ...ask, zips: [4] } }, { ...on, ask: { ...ask, sent: "x" } }, { ...on, ask: { ...ask, numbers: [1] } }, { ...on, doing: { ...doing, since: "x" } }, { ...on, last: { ...last, todo: "x" } }]) assert.equal(isApply(bad), false, JSON.stringify(bad)?.slice(0, 100));
  assert.deepEqual([...unpacked(packed(new Uint8Array([251, 255, 0, 62])))], [251, 255, 0, 62]);
  assert.ok(waiting.waiting.length > 0);
});
