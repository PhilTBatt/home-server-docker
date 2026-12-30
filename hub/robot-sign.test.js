// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { againMs, createRobotSign, endPath, livePath, mostMs, readHimself, stopHim, stopPath, stuckSays, watchSays } from "./robot-sign.js";

const told = (/** @type {number} */ n, /** @type {boolean} */ on) => ({ v: 1, n, on, go: on ? "0123abcd" : null });
const settle = async () => {
  for (let turn = 0; turn < 12; turn++) await new Promise((done) => setImmediate(done));
};
const pass = async (/** @type {number} */ ms, step = 100) => {
  for (let left = ms; left > 0; left -= step) {
    mock.timers.tick(Math.min(left, step));
    await settle();
  }
};

function rig() {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  /** @type {string[]} */
  const asks = [];
  /** @type {boolean[]} */
  const shown = [];
  const state = { answer: /** @type {(after: number) => unknown} */ (() => told(1, false)), seen: true };
  const held = () => new Promise(() => undefined);
  const sign = createRobotSign({
    async ask(address, init) {
      asks.push(address);
      const reply = await Promise.race([Promise.resolve(state.answer(Number(address.split("after=")[1]))), new Promise((_, no) => init.signal?.addEventListener("abort", () => no(new DOMException("stopped", "AbortError"))))]);
      return reply instanceof Response ? reply : replied(200, reply);
    },
    show: (looking) => void shown.push(looking),
    seen: () => state.seen,
    now: () => Date.now(),
  });
  return { sign, asks, shown, state, held };
}

test("with the switch off nothing's asked, and with it on the hub's held question says at once that he's looking and that he's done", async () => {
  const one = rig();
  one.sign.use(false);
  await pass(60_000, 1_000);
  assert.deepEqual([one.asks, one.shown], [[], []]);
  let on = false;
  let n = 1;
  one.state.answer = async (after) => {
    const until = Date.now() + 10_000;
    while (after === n && Date.now() < until) await new Promise((done) => setTimeout(done, 100));
    return told(n, on);
  };
  one.sign.use(true);
  await pass(25_000);
  assert.deepEqual([one.asks, one.shown], [[`${livePath}?after=-1`, ...Array(3).fill(`${livePath}?after=1`)], []], "it waits on one held question at a time");
  [on, n] = [true, 2];
  await pass(200);
  assert.deepEqual(one.shown, [true]);
  [on, n] = [false, 3];
  await pass(1_000);
  assert.deepEqual(one.shown, [true, false]);
});

test("the sign stays up when the hub stops answering, answers oddly or a login's gone, and only the hub's own word takes it down", async () => {
  const one = rig();
  one.state.answer = (after) => (after === 1 ? one.held() : told(1, true));
  one.sign.use(true);
  await pass(1_000);
  assert.equal(one.sign.looking(), true);
  for (const answer of [() => Promise.reject(new TypeError("away")), () => replied(502, {}), () => replied(200, { v: 1, on: false }), () => replied(200, { v: 2, n: 4, on: false }), one.held, () => replied(401, {})]) {
    one.state.answer = answer;
    const before = one.asks.length;
    await pass(mostMs * 2, 500);
    assert.equal(one.sign.looking(), true);
    if (answer === one.held) assert.ok(one.asks.length >= before + 2, "one that's never answered is given up on and asked again");
  }
  const asked = one.asks.length;
  await pass(60_000, 1_000);
  assert.equal(one.asks.length, asked, "a login that's gone isn't asked with again until something changes");
  one.state.answer = () => told(4, false);
  one.sign.look();
  await pass(500);
  assert.deepEqual(one.shown, [true, false]);
});

test("a hub that answers at once every time is never hammered, and one that fails is left a while", async () => {
  const one = rig();
  one.sign.use(true);
  await pass(10_000);
  assert.ok(one.asks.length <= 22, String(one.asks.length));
  one.state.answer = () => replied(500, {});
  await pass(1_000);
  const asked = one.asks.length;
  await pass(againMs * 5);
  assert.ok(one.asks.length - asked <= 5);
});

test("the switch going off, a lockdown and the hub's 404 each take it down, and it asks no more after a 404", async () => {
  for (const [name, end] of /** @type {[string, (one: ReturnType<typeof rig>) => void][]} */ ([["the switch", (one) => one.sign.use(false)], ["a lockdown", (one) => void (one.state.answer = () => replied(423, {}))], ["a 404", (one) => void (one.state.answer = () => replied(404, {}))]])) {
    const one = rig();
    one.state.answer = () => told(1, true);
    one.sign.use(true);
    await pass(700);
    end(one);
    await pass(1_000);
    assert.deepEqual(one.shown, [true, false], name);
    if (name === "a lockdown") continue;
    const asked = one.asks.length;
    await pass(60_000, 1_000);
    assert.equal(one.asks.length, asked, name);
  }
});

test("put away it asks nothing and keeps what it showed, and in view again it asks at once", async () => {
  const one = rig();
  one.state.answer = (after) => (after === 1 ? new Promise((done) => setTimeout(() => done(told(1, true)), 10_000)) : told(1, true));
  one.sign.use(true);
  await pass(1_000);
  one.state.seen = false;
  await pass(20_000, 500);
  const asked = one.asks.length;
  await pass(60_000, 1_000);
  assert.deepEqual([one.asks.length, one.sign.looking()], [asked, true]);
  one.state.seen = true;
  one.state.answer = () => told(2, false);
  one.sign.look();
  await pass(100);
  assert.deepEqual([one.asks.at(-1), one.sign.looking()], [`${livePath}?after=-1`, false]);
});

test("Stop ends his go, and ends drive mode when that can't be done", async () => {
  mock.timers.reset();
  const run = async (/** @type {Record<string, () => Response>} */ answers) => {
    /** @type {[string, unknown][]} */
    const sent = [];
    const done = await stopHim(async (address, init) => {
      sent.push([address, init.body ?? null]);
      assert.ok(init.signal instanceof AbortSignal, "a Stop that's never answered is given up on");
      return answers[address]();
    });
    return [done, sent];
  };
  const end = [endPath, JSON.stringify({ why: "asked", say: "" })];
  assert.deepEqual(await run({ [endPath]: () => replied(200, { on: false }) }), [true, [end]]);
  assert.deepEqual(await run({ [endPath]: () => replied(500, {}), [stopPath]: () => replied(200, {}) }), [true, [end, [stopPath, null]]]);
  const away = () => {
    throw new TypeError("away");
  };
  assert.deepEqual(await run({ [endPath]: away, [stopPath]: away }), [false, [end, [stopPath, null]]]);
  assert.deepEqual([readHimself(null), readHimself({ v: 1, n: 1.5, on: true }), readHimself(told(3, true))], [null, null, { n: 3, on: true }]);
});

/** @param {{ on?: boolean, himself?: any }} [given] */
async function phone({ on = true, himself = told(1, true) } = {}) {
  const state = { himself, end: /** @type {any} */ ({ on: false }), stop: /** @type {any} */ ({ on: false }) };
  const page = await openPage({ features: { driveMode: true, ...(on ? { jarvisDrives: true } : {}) }, replies: { ...pageReplies(), [livePath]: () => state.himself, [endPath]: () => {
    if (state.end !== offline) state.himself = told(2, false);
    return state.end;
  }, [stopPath]: () => state.stop }, around: { performance: { now: () => Date.now() } } });
  await page.pass(200, 100);
  return { ...page, state };
}

test("while he's looking the phone says so on every tab with a Stop, over what's there, and Stop takes it down", async () => {
  const page = await phone();
  for (const tab of ["home", "day", "travel", "room", "media", "workshop", "more", "jarvis", "settings"]) {
    await page.open(tab);
    assert.deepEqual([page.shown("robot-sign"), page.shown("robot-sign-stop")], [true, true], tab);
  }
  assert.match(page.text("robot-sign-open"), /Jarvis is driving the robot and looking through its camera/);
  assert.equal(page.text("robot-sign-note"), watchSays);
  await page.click("robot-sign-stop");
  await page.pass(1_000, 100);
  assert.deepEqual([page.shown("robot-sign"), page.asks.filter((ask) => ask.method === "POST" && ask.path.startsWith("/api/drive")).map((ask) => [ask.path, ask.body])], [false, [[endPath, { why: "asked", say: "" }]]]);
});

test("a sheet that's open has the bar and its Stop in it, the top one of two, and it's back in its place when they're shut", async () => {
  const page = await phone();
  const bar = page.byId("robot-sign");
  const home = bar.parentElement;
  const next = bar.nextElementSibling;
  const [under, over] = [page.byId("read-sheet"), page.byId("menu-sheet")];
  const at = async () => (await page.pass(100, 100), [bar.parentElement?.id || "home", page.shown("robot-sign-stop")]);
  const unseen = page.byId("notebook-sheet");
  unseen.showModal();
  assert.deepEqual(await at(), ["home", true], "never in one on a page that isn't up");
  unseen.close();
  under.showModal();
  assert.deepEqual(await at(), ["read-sheet", true]);
  over.showModal();
  assert.deepEqual(await at(), ["menu-sheet", true]);
  over.close();
  assert.deepEqual(await at(), ["read-sheet", true]);
  await page.click("robot-sign-stop");
  await page.pass(1_000, 100);
  assert.deepEqual([page.asked(endPath, "POST"), bar.hidden, bar.parentElement === home, bar.nextElementSibling === next], [1, true, true, true], "Stop works from there, and the bar isn't left in a sheet");
  page.state.himself = told(3, true);
  await page.pass(1_000, 100);
  assert.deepEqual(await at(), ["read-sheet", true], "it comes up in a sheet that was open already");
  under.close();
  assert.deepEqual([await at(), bar.parentElement === home, bar.nextElementSibling === next], [["home", true], true, true]);
});

test("a Stop that didn't get through says so and leaves the sign up", async () => {
  const page = await phone();
  Object.assign(page.state, { end: offline, stop: offline });
  await page.click("robot-sign-stop");
  await page.pass(1_000, 100);
  assert.deepEqual([page.shown("robot-sign"), page.text("robot-sign-note"), page.text("robot-sign-stop"), page.byId("robot-sign-stop").disabled], [true, stuckSays, "Stop", false]);
});

test("tapping the sign opens the drive page the way the app opens it, and a phone that's put away stops asking", async () => {
  const page = await phone();
  Object.assign(page.page, { hidden: true });
  page.page.dispatchEvent(pageEvent("visibilitychange"));
  await page.pass(1_000, 100);
  page.forget();
  await page.pass(20_000, 500);
  assert.equal(page.asked(livePath), 0);
  Object.assign(page.page, { hidden: false });
  page.page.dispatchEvent(pageEvent("visibilitychange"));
  await page.pass(500, 100);
  assert.ok(page.asked(livePath) > 0);
  /** @type {string[]} */
  const went = [];
  Object.assign(page.view.location, { assign: (/** @type {string} */ to) => void went.push(to) });
  await page.click("robot-sign-open");
  await page.pass(500, 100);
  assert.deepEqual(went, ["drive.html?from=app"]);
});

test("with the switch off the phone asks nothing about it and shows nothing, and nobody driving shows nothing", async () => {
  const off = await phone({ on: false });
  await off.pass(30_000, 1_000);
  assert.deepEqual([off.shown("robot-sign"), off.asks.filter((ask) => ask.path.includes("himself"))], [false, []]);
  off.byId("menu-sheet").showModal();
  await off.pass(100, 100);
  assert.equal(off.byId("robot-sign").closest("dialog"), null);
  assert.equal((await phone({ himself: told(1, false) })).shown("robot-sign"), false);
});

test("the bar lies over the page with the other bars at the bottom, never among Home's tiles", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.ok(html.indexOf('id="robot-sign"') > html.indexOf('<div class="bottom">') && html.indexOf('id="robot-sign"') < html.indexOf('<nav class="tabs"'));
  assert.match(css, /\n\.robot-sign\[hidden\] \{\n {2}display: none;\n\}/);
  assert.match(css, /\n#dashboard:has\(\.robot-sign:not\(\[hidden\]\)\) \.tab \{\n {2}padding-bottom:/, "the last thing on a page can still be scrolled clear of it");
});
