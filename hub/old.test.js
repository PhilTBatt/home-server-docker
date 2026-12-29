// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { transform } from "esbuild";
import { PageDocument, PageTarget, pageEvent } from "./page-dom.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const html = read("./old.html");
const code = read("./old.js");
const css = read("./old.css");
const token = "t".repeat(43);
const good = { name: "Bench phone", time: "17:46", day: "Tuesday 29 December", state: "ok", title: "Home", under: "Nothing playing", buttons: [{ id: "b1", name: "Lights on or off", hold: null }, { id: "b2", name: "Hold to talk", hold: "Mute Jarvis" }] };
const fine = { ok: true, did: "lights-switch", said: "Lights on", again: null, hold: null, holding: false };

/**
 * @typedef {{ method: string, path: string, headers: Record<string, string>, body: any, at: number, aborted: boolean, answer: (status: number, body: unknown) => void }} Sent
 */

/** @param {{ kept?: string | null, storage?: "works" | "throws" | "forgets", wake?: any }} [options] */
function openOld(options = {}) {
  let clock = 1_000_000;
  let next = 1;
  /** @type {Map<number, { at: number, run: () => void, every: number | null }>} */
  const timers = new Map();
  /** @type {Sent[]} */
  const sent = [];
  /** @type {Map<string, string>} */
  const store = new Map(options.kept == null ? [] : [["hub-old-phone", options.kept]]);
  /** @type {any} */
  const view = new PageTarget();
  const page = new PageDocument(html, view);
  const refuse = () => {
    throw new Error("QuotaExceededError");
  };
  class OldDate {
    getTime() {
      return clock;
    }
  }
  class Request {
    constructor() {
      this.readyState = 0;
      this.status = 0;
      this.responseText = "";
      /** @type {(() => void) | null} */
      this.onreadystatechange = null;
      /** @type {Sent} */
      this.kept = { method: "", path: "", headers: {}, body: null, at: 0, aborted: false, answer: (status, body) => {
        this.readyState = 4;
        this.status = status;
        this.responseText = typeof body === "string" ? body : JSON.stringify(body);
        this.onreadystatechange?.();
      } };
    }
    /** @param {string} method @param {string} path */
    open(method, path) {
      this.kept.method = method;
      this.kept.path = path;
    }
    /** @param {string} name @param {string} value */
    setRequestHeader(name, value) {
      this.kept.headers[name] = value;
    }
    /** @param {string | null} body */
    send(body) {
      this.kept.body = body === null ? null : JSON.parse(body);
      this.kept.at = clock;
      sent.push(this.kept);
    }
    abort() {
      this.kept.aborted = true;
    }
  }
  const setTimer = (/** @type {() => void} */ run, /** @type {number} */ ms, /** @type {number | null} */ every) => {
    timers.set(next, { at: clock + ms, run, every });
    return next++;
  };
  const window = Object.assign(view, {
    localStorage: options.storage === "throws" ? { getItem: refuse, setItem: refuse, removeItem: refuse } : { getItem: (/** @type {string} */ key) => store.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void (options.storage === "forgets" ? null : store.set(key, value)), removeItem: (/** @type {string} */ key) => void store.delete(key) },
  });
  const clear = (/** @type {number} */ id) => void timers.delete(id);
  const context = vm.createContext({ window, document: page, navigator: options.wake === undefined ? {} : { wakeLock: options.wake }, XMLHttpRequest: Request, Date: OldDate, setTimeout: (/** @type {() => void} */ run, /** @type {number} */ ms) => setTimer(run, ms, null), clearTimeout: clear, setInterval: (/** @type {() => void} */ run, /** @type {number} */ ms) => setTimer(run, ms, ms), clearInterval: clear });
  vm.runInContext(code, context);
  const pass = (/** @type {number} */ ms) => {
    const until = clock + ms;
    for (;;) {
      const due = [...timers].filter(([, one]) => one.at <= until).sort(([, one], [, other]) => one.at - other.at)[0];
      if (due === undefined) break;
      const [id, one] = due;
      clock = one.at;
      if (one.every === null) timers.delete(id);
      else one.at += one.every;
      one.run();
    }
    clock = until;
  };
  const part = (/** @type {string} */ id) => {
    const found = page.getElementById(id);
    assert.ok(found, id);
    return found;
  };
  const buttons = () => page.querySelectorAll(".press");
  const touch = (/** @type {string} */ type, /** @type {number} */ at, finger = 0) => {
    const event = pageEvent(type, { changedTouches: [{ identifier: finger }] });
    buttons()[at].dispatchEvent(event);
    return event;
  };
  return {
    sent, store, page, part, pass, touch, buttons, view,
    text: (/** @type {string} */ id) => part(id).textContent,
    join(/** @type {string} */ typed) {
      part("code").value = typed;
      part("join").requestSubmit();
    },
    polls: () => sent.filter((one) => one.path === "/api/gadgets/page"),
    presses: () => sent.filter((one) => one.path === "/api/gadgets/presses"),
    said: () => (part("said").hidden ? null : part("said").textContent),
  };
}

/** @param {Parameters<typeof openOld>[0]} [options] */
function joined(options = {}) {
  const old = openOld({ kept: token, ...options });
  old.polls()[0].answer(200, good);
  return old;
}

const actions = (/** @type {ReturnType<typeof openOld>} */ old) => old.presses().map((one) => one.body.action);

test("a phone that hasn't joined asks for the 8 numbers, and asks the hub nothing until it has them", () => {
  const old = openOld();
  assert.equal(old.part("join").hidden, false);
  assert.equal(old.part("page").hidden, true);
  old.pass(60_000);
  old.join("1234 567");
  assert.equal(old.text("join-said"), "It's 8 numbers.");
  assert.equal(old.sent.length, 0);
});

test("the right numbers join it, keep its key and show the page", () => {
  const old = openOld();
  old.join("1234 5678");
  old.join("1234 5678");
  assert.equal(old.sent.length, 1, "a second tap while it's asking sends nothing");
  assert.deepEqual([old.sent[0].method, old.sent[0].path, old.sent[0].body], ["POST", "/api/gadgets/join", { code: "12345678" }]);
  assert.equal(old.sent[0].headers.Authorization, undefined);
  old.sent[0].answer(201, { id: "oldphone-1", token, name: "Bench phone" });
  assert.equal(old.store.get("hub-old-phone"), token);
  assert.equal(old.part("page").hidden, false);
  assert.equal(old.part("code").value, "");
  assert.equal(old.polls()[0].headers.Authorization, `Bearer ${token}`);
  old.polls()[0].answer(200, good);
  assert.deepEqual(["time", "day", "title", "under", "name"].map(old.text), ["17:46", "Tuesday 29 December", "Home", "Nothing playing", "Bench phone"]);
  assert.deepEqual(old.buttons().map((one) => one.textContent), ["Lights on or off", "Hold to talkHold: Mute Jarvis"]);
  assert.equal(old.said(), null);
});

test("wrong numbers say what the hub said, and no answer doesn't blame the numbers", () => {
  const old = openOld();
  old.join("00000000");
  old.sent[0].answer(401, { error: "Those numbers aren't right, or they've run out" });
  assert.equal(old.text("join-said"), "Those numbers aren't right, or they've run out");
  assert.equal(old.store.size, 0);
  old.join("00000000");
  old.pass(15_000);
  assert.match(old.text("join-said"), /^Can't reach the hub/);
  assert.equal(old.part("go").disabled, false);
  old.join("00000000");
  old.sent[2].answer(502, "<html>");
  assert.match(old.text("join-said"), /^Can't reach the hub/);
});

test("a browser that won't keep anything still works until it's closed, and says so", () => {
  for (const storage of /** @type {const} */ (["throws", "forgets"])) {
    const old = openOld({ storage });
    old.join("12345678");
    old.sent[0].answer(201, { id: "oldphone-1", token, name: "Bench phone" });
    assert.match(old.said() ?? "", /won't remember/, storage);
    old.polls()[0].answer(200, good);
    assert.equal(old.text("time"), "17:46");
  }
});

test("it asks every five seconds, one at a time", () => {
  const old = joined();
  old.pass(4_999);
  assert.equal(old.polls().length, 1);
  old.pass(1);
  assert.equal(old.polls().length, 2);
  old.view.dispatchEvent(pageEvent("online"));
  old.pass(7_000);
  assert.equal(old.polls().length, 2, "the last one hasn't answered");
});

test("with no hub it takes the time and the words down, dims the buttons, asks less and less often, and comes back", () => {
  const old = joined();
  old.pass(5_000 + 8_000);
  assert.equal(old.polls()[1].aborted, true);
  assert.deepEqual([old.text("time"), old.text("day"), old.text("title")], ["--:--", "", "Can't reach the hub"]);
  assert.match(old.part("page").className, /away/);
  assert.equal(old.buttons().length, 2);
  for (const gap of [5_000, 10_000, 20_000, 30_000, 30_000]) {
    const asked = old.polls().length;
    old.pass(gap - 1);
    assert.equal(old.polls().length, asked, `not before ${gap}`);
    old.pass(1);
    assert.equal(old.polls().length, asked + 1, `after ${gap}`);
    old.polls()[asked].answer(502, "");
  }
  old.touch("touchstart", 0);
  assert.equal(old.presses().length, 0, "a dimmed button sends nothing");
  assert.equal(old.said(), "Can't reach the hub");
  old.polls()[old.polls().length - 1].answer(200, good);
  assert.doesNotMatch(old.part("page").className, /away/);
  assert.equal(old.text("time"), "17:46");
});

test("a key the hub no longer knows is forgotten and the numbers are asked for, but a refusal at the door isn't that", () => {
  const door = openOld({ kept: token });
  door.polls()[0].answer(401, { error: "plain http", door: "plain" });
  assert.equal(door.store.get("hub-old-phone"), token);
  assert.equal(door.part("page").hidden, false);
  const old = joined();
  old.pass(5_000);
  old.polls()[1].answer(401, { error: "Unauthorized" });
  assert.equal(old.store.get("hub-old-phone"), token, "a hub that's off or can't read its file says the same, so the key stays");
  assert.equal(old.part("join").hidden, false);
  assert.match(old.text("join-said"), /isn't letting this phone in/);
  old.part("code").value = "1234";
  old.pass(29_000);
  assert.equal(old.polls().length, 2, "it asks slowly");
  old.pass(1_000);
  old.polls()[2].answer(401, { error: "Unauthorized" });
  assert.equal(old.part("code").value, "1234", "and leaves what's being typed alone");
  old.pass(60_000);
  old.polls()[3].answer(200, good);
  assert.deepEqual([old.part("join").hidden, old.part("page").hidden], [true, false]);
  old.touch("touchstart", 0);
  assert.equal(old.presses().length, 1, "and its buttons work again");
  const pressed = joined();
  pressed.touch("touchstart", 0);
  pressed.presses()[0].answer(401, { error: "Unauthorized" });
  assert.equal(pressed.store.get("hub-old-phone"), token);
  assert.equal(pressed.part("join").hidden, false);
});

test("a phone that was removed asks nine more times at most, well under the thirty wrong keys that would suggest a lockdown", () => {
  const old = joined();
  old.pass(5_000);
  let answered = 1;
  for (let at = 0; at < 24 * 60; at++) {
    for (const one of old.polls().slice(answered)) one.answer(401, { error: "Unauthorized" });
    answered = old.polls().length;
    old.pass(60_000);
  }
  assert.equal(old.polls().length, 10);
  assert.equal(old.part("join").hidden, false);
});

test("a hold that already says hold isn't said twice", () => {
  const old = joined();
  old.pass(5_000);
  old.polls()[1].answer(200, { ...good, buttons: [{ id: "b1", name: "Home", hold: "Hold to talk" }, { id: "b2", name: "Lights", hold: "Lights off" }] });
  assert.deepEqual(old.buttons().map((one) => one.textContent), ["HomeHold to talk", "LightsHold: Lights off"]);
});

test("a page whose presses the hub counts as old says to press again, and the next one is a new run", () => {
  const old = joined();
  old.touch("touchstart", 0);
  const first = old.presses()[0];
  first.answer(200, { ok: false, did: null, said: "", why: "repeat" });
  assert.match(old.said(), /Press it again/);
  old.touch("touchend", 0);
  const next = old.presses()[1].body;
  assert.notEqual(next.boot, first.body.boot);
  assert.equal(next.n, 1);
});

test("switched off on the hub is said, and the key is kept", () => {
  const old = openOld({ kept: token });
  old.polls()[0].answer(404, { error: "off" });
  assert.equal(old.text("title"), "Gadgets are switched off on the hub");
  assert.equal(old.store.get("hub-old-phone"), token);
});

test("a press goes down then up, in order and one at a time, and what the hub said shows for a few seconds", () => {
  const old = joined();
  const event = old.touch("touchstart", 0);
  assert.equal(event.defaultPrevented, true, "so no mouse press follows it");
  assert.match(old.buttons()[0].className, /down/);
  old.pass(80);
  old.touch("touchend", 0);
  assert.equal(old.buttons()[0].className, "press");
  assert.deepEqual(actions(old), ["down"], "up waits for down's answer");
  const { boot, ...first } = old.presses()[0].body;
  assert.match(boot, /^[a-z0-9]{8,32}$/);
  assert.deepEqual(first, { n: 1, ago: 0, button: "b1", action: "down" });
  assert.equal(old.presses()[0].headers.Authorization, `Bearer ${token}`);
  old.pass(120);
  old.presses()[0].answer(200, fine);
  assert.equal(old.said(), "Lights on");
  assert.deepEqual(old.presses()[1].body, { boot, n: 2, ago: 120, button: "b1", action: "up" });
  old.presses()[1].answer(200, { ...fine, did: null, said: "" });
  assert.equal(old.said(), "Lights on", "a quiet answer doesn't wipe it");
  old.pass(4_880);
  old.pass(200);
  assert.equal(old.said(), null);
});

test("a finger's press isn't pressed again by the mouse events old browsers make from it", () => {
  const old = joined();
  old.touch("touchstart", 0);
  old.touch("touchend", 0);
  old.buttons()[0].dispatchEvent(pageEvent("mousedown", { button: 0 }));
  old.buttons()[0].dispatchEvent(pageEvent("mouseup", { button: 0 }));
  old.buttons()[0].click();
  for (let at = 0; at < old.presses().length; at += 1) old.presses()[at].answer(200, fine);
  assert.deepEqual(actions(old), ["down", "up"]);
});

test("a mouse and a keyboard work too, once each", () => {
  const old = joined();
  old.buttons()[0].dispatchEvent(pageEvent("mousedown", { button: 2 }));
  old.buttons()[0].dispatchEvent(pageEvent("mousedown", { button: 0 }));
  old.page.body.dispatchEvent(pageEvent("mouseup", { button: 0 }));
  old.buttons()[0].click();
  for (let at = 0; at < old.presses().length; at += 1) old.presses()[at].answer(200, fine);
  assert.deepEqual(actions(old), ["down", "up"]);
  old.pass(1_500);
  old.buttons()[0].click();
  for (let at = 2; at < old.presses().length; at += 1) old.presses()[at].answer(200, fine);
  assert.deepEqual(actions(old), ["down", "up", "down", "up"]);
});

test("a second finger on the same button does nothing, and on another it's a press of its own", () => {
  const old = joined();
  old.touch("touchstart", 0, 1);
  old.touch("touchstart", 0, 2);
  old.touch("touchend", 0, 2);
  old.touch("touchstart", 1, 3);
  old.touch("touchend", 0, 1);
  old.touch("touchend", 1, 3);
  for (let at = 0; at < old.presses().length; at += 1) old.presses()[at].answer(200, fine);
  assert.deepEqual(old.presses().map((one) => `${one.body.button} ${one.body.action}`), ["b1 down", "b2 down", "b1 up", "b2 up"]);
  assert.deepEqual(old.presses().map((one) => one.body.n), [1, 2, 3, 4]);
});

test("held is sent only while the finger's still down that long after the press began", () => {
  const old = joined();
  old.touch("touchstart", 1);
  old.pass(100);
  old.presses()[0].answer(200, { ...fine, did: null, said: "", hold: 400 });
  old.pass(299);
  assert.deepEqual(actions(old), ["down"]);
  old.pass(1);
  assert.deepEqual(actions(old), ["down", "held"]);
  old.presses()[1].answer(200, { ...fine, said: "Muted" });
  assert.equal(old.said(), "Muted");
  old.touch("touchend", 1);
  assert.deepEqual(actions(old), ["down", "held", "up"]);
  const tap = joined();
  tap.touch("touchstart", 1);
  tap.presses()[0].answer(200, { ...fine, hold: 400 });
  tap.pass(200);
  tap.touch("touchend", 1);
  tap.pass(1_000);
  assert.deepEqual(actions(tap), ["down", "up"]);
  const slow = joined();
  slow.touch("touchstart", 1);
  slow.pass(500);
  slow.touch("touchend", 1);
  slow.pass(300);
  slow.presses()[0].answer(200, { ...fine, hold: 400 });
  slow.pass(1_000);
  assert.deepEqual(actions(slow), ["down", "up"], "a finger already lifted is never a hold, however late the hub answers");
});

test("a held that had to wait its turn isn't sent once the finger has gone", () => {
  const old = joined();
  old.touch("touchstart", 1, 1);
  old.presses()[0].answer(200, { ...fine, hold: 400 });
  old.pass(350);
  old.touch("touchstart", 0, 2);
  old.pass(100);
  old.touch("touchend", 1, 1);
  old.presses()[1].answer(200, fine);
  assert.deepEqual(old.presses().map((one) => `${one.body.button} ${one.body.action}`), ["b2 down", "b1 down", "b2 up"]);
});

test("while a hold is going it says alive each second, and stops the moment the finger lifts or the hub says it's over", () => {
  const old = joined();
  old.touch("touchstart", 1);
  old.presses()[0].answer(200, { ...fine, hold: 250 });
  old.pass(250);
  old.presses()[1].answer(200, { ...fine, holding: true });
  old.pass(1_000);
  assert.deepEqual(actions(old), ["down", "held", "alive"]);
  old.pass(2_000);
  assert.equal(old.presses().length, 3, "never a second one while the first is waiting");
  old.presses()[2].answer(200, { ...fine, holding: true });
  old.touch("touchend", 1);
  old.presses()[3].answer(200, fine);
  old.pass(5_000);
  assert.deepEqual(actions(old), ["down", "held", "alive", "up"]);
  const over = joined();
  over.touch("touchstart", 1);
  over.presses()[0].answer(200, { ...fine, hold: 250 });
  over.pass(250);
  over.presses()[1].answer(200, { ...fine, holding: true });
  over.pass(1_000);
  over.presses()[2].answer(200, { ...fine, holding: false });
  over.pass(5_000);
  assert.deepEqual(actions(over), ["down", "held", "alive"]);
});

test("a touch the phone takes away ends a hold but never counts as a tap", () => {
  const old = joined();
  old.touch("touchstart", 1);
  old.presses()[0].answer(200, { ...fine, hold: 400 });
  old.touch("touchcancel", 1);
  old.pass(1_000);
  assert.deepEqual(actions(old), ["down"]);
  const held = joined();
  held.touch("touchstart", 1);
  held.presses()[0].answer(200, { ...fine, hold: 400 });
  held.pass(400);
  held.presses()[1].answer(200, { ...fine, holding: true });
  held.page.hidden = true;
  held.page.dispatchEvent(pageEvent("visibilitychange"));
  assert.deepEqual(actions(held), ["down", "held", "up"]);
});

test("a press with no answer says it might not have worked, and is never sent again", () => {
  const old = joined();
  old.touch("touchstart", 0);
  old.touch("touchend", 0);
  old.pass(4_000);
  assert.equal(old.presses()[0].aborted, true);
  assert.match(old.said() ?? "", /might not have got through/);
  old.presses()[1].answer(200, { ...fine, said: "" });
  old.pass(60_000);
  assert.deepEqual(actions(old), ["down", "up"]);
  const late = joined();
  late.touch("touchstart", 0);
  late.presses()[0].answer(200, { ...fine, ok: false, why: "late", said: "" });
  assert.match(late.said() ?? "", /did nothing/);
  assert.match(late.part("said").className, /wrong/);
});

test("new buttons wait for the finger to lift, so a press never loses its end", () => {
  const old = joined();
  old.touch("touchstart", 0);
  old.presses()[0].answer(200, fine);
  old.pass(5_000);
  const kept = old.buttons()[0];
  old.polls()[1].answer(200, { ...good, buttons: [{ id: "b3", name: "Next song", hold: null }] });
  assert.equal(old.buttons()[0], kept);
  old.touch("touchend", 0);
  assert.deepEqual(old.buttons().map((one) => one.textContent), ["Next song"]);
  assert.equal(old.part("buttons").className, "buttons few1");
});

test("the hub's words are only ever text, odd buttons are left out and there are never more than six", () => {
  const old = openOld({ kept: token });
  const name = "<img src=x onerror=alert(1)>";
  old.polls()[0].answer(200, { ...good, title: name, buttons: [null, { id: 4, name: "x" }, ...Array.from({ length: 9 }, (_, at) => ({ id: `b${at}`, name, hold: null }))] });
  assert.equal(old.text("title"), name);
  assert.equal(old.buttons().length, 6);
  assert.equal(old.buttons()[0].textContent, name);
  assert.equal(old.page.querySelectorAll("img").length, 0);
  assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacent|document\.write|eval\(|new Function/);
});

test("guest mode and a lockdown are said when the hub sends no words of its own", () => {
  for (const [state, says] of [["locked", "Locked down"], ["guest", "Guest mode"]]) {
    const old = openOld({ kept: token });
    old.polls()[0].answer(200, { ...good, state, title: "", under: "", buttons: [] });
    assert.equal(old.text("title"), says);
    assert.equal(old.buttons().length, 0);
  }
});

test("forgetting the hub takes two taps close together", () => {
  const old = joined();
  old.part("forget").click();
  assert.equal(old.text("forget"), "Tap again to forget");
  old.pass(4_000);
  assert.equal(old.text("forget"), "Forget this hub");
  old.part("forget").click();
  assert.equal(old.store.get("hub-old-phone"), token);
  old.part("forget").click();
  assert.equal(old.store.size, 0);
  assert.equal(old.part("join").hidden, false);
  assert.match(old.text("join-said"), /Gadgets page too/);
});

test("the screen's kept on where the browser can, once, and nothing's said where it can't", async () => {
  let asked = 0;
  const wake = { request: async () => {
    asked += 1;
    return new PageTarget();
  } };
  const old = joined({ wake });
  await new Promise((done) => setImmediate(done));
  old.touch("touchstart", 0);
  assert.equal(asked, 1);
  const refused = joined({ wake: { request: async () => Promise.reject(new Error("no")) } });
  await new Promise((done) => setImmediate(done));
  assert.equal(refused.said(), null);
});

test("old.js is plain enough for a browser from 2012", async () => {
  const plain = /** @type {import("esbuild").TransformOptions} */ ({ loader: "js", supported: { "object-extensions": false } });
  const old = (await transform(code, { ...plain, target: "es5" })).code;
  assert.ok(old === (await transform(code, { ...plain, target: "esnext" })).code, "nothing in it needed changing for ES5");
  const count = (/** @type {string} */ text, /** @type {RegExp} */ what) => (text.match(what) ?? []).length;
  for (const what of [/\bfunction\b/g, /\b(\w+): \1\b/g]) assert.equal(count(code, what), count(old, what), "no short ways of writing an object's parts");
  assert.doesNotMatch(code, /\b(?:fetch|Promise|Symbol|Map|Set|URLSearchParams|AbortController)\s*[.(]|\.(?:closest|includes|padStart|padEnd|startsWith|endsWith|find|findIndex|classList|dataset|append|prepend|replaceChildren|remove|matches|repeat)\b|Object\.(?:assign|entries|values)|Array\.from|\.finally\(|\bimport\b|\bexport\b/);
  assert.match(html, /<script src="old\.js"><\/script>/);
  assert.doesNotMatch(html, /type="module"|<style| style=| on[a-z]+=|https?:/);
});

test("old.css has nothing an old browser would drop", () => {
  assert.doesNotMatch(css, /var\(|--[a-z]|display:\s*(?:grid|flex)|\bgap:|clamp\(|min\(|max\(|\binset:|:is\(|:where\(|:has\(|:not\(|aspect-ratio|@supports|@layer|\d(?:dvh|svh|vh|vw|rem)\b|url\(/);
  for (const [, block] of css.matchAll(/\{([^{}]*)\}/g)) if (/\n\s*box-sizing/.test(block)) assert.match(block, /-webkit-box-sizing/);
});
