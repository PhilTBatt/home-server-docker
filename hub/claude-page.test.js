// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { afterLoad, afterMessage, afterTick, answerFor, boxHeight, boxWidth, createPageFrame, frameAttributes, frameRules, frameScale, framesHere, frameView, hiddenFromGuests, hubOrigin, isShownPage, keptNote, kindName, newWatch, notHereWords, sandboxOrigin, senderName, sourceLinks, sourcesLine } from "./claude-page.js";

const policy = (() => {
  const text = readFileSync(new URL("../api/src/modules/canvas/box-policy.ts", import.meta.url), "utf8");
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("} as const;") + 1));
})();
const key = "0123456789abcdef01234567";
const src = `https://sandbox.home/p/${key}`;

/** @returns {import("./claude-page.js").ShownPage} */
function shown(fields = {}) {
  return { from: "claude-code", id: "good-page", state: "draft", title: "A good page", type: "toy", summary: "Something to poke at.", sources: [{ title: "A page read for this", url: "https://example.org/read" }], steps: null, messages: ["answered", "done"], seconds: 300, ageMs: 0, private: false, src, ...fields };
}

test("the frame's attributes, the box's size and the sandbox's address are box-policy.ts's own, so the wall and the hub can't drift apart", () => {
  assert.deepEqual(frameRules, policy.iframe);
  assert.deepEqual([boxWidth, boxHeight], [policy.box.width, policy.box.height]);
  assert.equal(policy.wallFrameSrc.replace("{sandbox}", sandboxOrigin), "frame-src https://sandbox.home");
  assert.match(readFileSync(new URL("../caddy/Caddyfile", import.meta.url), "utf8"), /; frame-src https:\/\/sandbox\.home"\n/);
});

test("the frame is built with the sandbox, allow, referrer policy and csp before its address, and only for an address of the sandbox's own shape", () => {
  const attributes = frameAttributes(src);
  assert.deepEqual(attributes, [["sandbox", "allow-scripts"], ["allow", ""], ["referrerpolicy", "no-referrer"], ["csp", policy.iframe.csp], ["width", "1200"], ["height", "540"], ["src", src]]);
  assert.ok(!attributes?.some(([name]) => /^(srcdoc|name|allowfullscreen|loading|on)/.test(name)), "nothing else goes into the page");
  for (const odd of ["", `http://sandbox.home/p/${key}`, `https://sandbox.home/p/${key}?x=1`, `https://sandbox.home/p/${key}#x`, `https://sandbox.home.example/p/${key}`, `https://hub.home/p/${key}`, `https://sandbox.home/p/${key.toUpperCase()}`, `https://sandbox.home/p/${key}0`, `https://sandbox.home//p/${key}`, "javascript:alert(1)", "data:text/html,x", "about:blank"]) assert.equal(frameAttributes(odd), null, odd);
});

test("the wall takes a page's details only in exactly the shape the hub sends", () => {
  assert.ok(isShownPage(shown()));
  assert.ok(isShownPage(shown({ steps: 4, sources: [], messages: [], private: true, state: "kept", from: "jarvis" })));
  for (const odd of [{ from: "someone" }, { id: "Big" }, { state: "gone" }, { title: "" }, { title: "x".repeat(61) }, { type: "game" }, { summary: "x".repeat(141) }, { sources: [{ title: "x", url: "http://example.org" }] }, { sources: [{ title: "x", url: "https://example.org", extra: 1 }] }, { steps: 1.5 }, { messages: ["shout"] }, { seconds: 4 }, { seconds: 601 }, { ageMs: -1 }, { private: "no" }, { src: "https://evil.example/p/x" }]) assert.ok(!isShownPage(shown(odd)), JSON.stringify(odd));
  assert.ok(!isShownPage(null) && !isShownPage([]) && !isShownPage("page"));
});

test("sources become links only from a plain https address, named by the real host, and on the wall they're plain words", () => {
  const links = sourceLinks([
    { title: "Wikipedia", url: "https://en.wikipedia.org/wiki/Transistor" },
    { title: "Look-alike", url: "https://xn--pple-43d.com/login" },
    { title: "Unicode look-alike", url: "https://аpple.com/login" },
    { title: "With a name in it", url: "https://someone:secret@example.org/x" },
    { title: "On a port", url: "https://example.org:8443/x" },
    { title: "Plain", url: "http://example.org/x" },
    { title: "Script", url: "javascript:alert(1)" },
    { title: "Data", url: "data:text/html,x" },
    { title: "Broken", url: "https://[::1" },
  ]);
  assert.deepEqual(links.map((one) => one.host), ["en.wikipedia.org", "xn--pple-43d.com", "xn--pple-43d.com"], "the hostname as the browser will really use it, punycode and all");
  assert.equal(links[0]?.url, "https://en.wikipedia.org/wiki/Transistor");
  assert.equal(sourcesLine([]), "");
  assert.equal(sourcesLine([{ title: "a", url: "https://a.example/1" }, { title: "a again", url: "https://a.example/2" }]), "Sources: a.example");
  assert.equal(sourcesLine(["a", "b", "c", "d", "e", "f"].map((name) => ({ title: name, url: `https://${name}.example/` }))), "Sources: a.example, b.example, c.example, d.example and 2 more");
  assert.equal(sourcesLine([{ title: "x", url: "http://plain.example/" }]), "");
  assert.doesNotMatch(readFileSync(new URL("./claude-page.js", import.meta.url), "utf8"), /URL\.canParse/, "it needs Chrome 120, newer than anything else the wall uses");
});

test("a page is removed the second time its frame loads, when its seconds run out, and after 20 dropped messages", () => {
  const watch = newWatch(shown({ seconds: 60, ageMs: 10_000 }), 1_000);
  assert.equal(watch.endsAt, 51_000);
  assert.equal(afterLoad(watch), null);
  assert.equal(afterLoad(watch), "loaded again");
  const timed = newWatch(shown({ seconds: 10 }), 0);
  assert.equal(afterTick(timed, 9_999), null);
  assert.equal(afterTick(timed, 10_000), "time");
  const noisy = newWatch(shown(), 0);
  const frame = {};
  let closed = null;
  for (let i = 0; i < 20 && closed === null; i++) closed = afterMessage(noisy, { source: frame, origin: "null", data: { hub: "page", v: 1, type: "shout" } }, frame, ["done"], i).closed;
  assert.equal(closed, "noisy");
  assert.equal(noisy.rate.dropped, 20);
  assert.deepEqual(afterMessage(noisy, { source: frame, origin: "null", data: { hub: "page", v: 1, type: "done" } }, frame, ["done"], 100), { send: null, closed: "noisy" }, "nothing more is sent once it's closing");
});

test("only a good message from the frame itself, sandboxed, of a type the page declared, is sent on", () => {
  const frame = {};
  const watch = newWatch(shown(), 0);
  const good = { source: frame, origin: "null", data: { hub: "page", v: 1, type: "answered", value: "B" } };
  assert.deepEqual(afterMessage(watch, good, frame, ["answered"], 1), { send: { type: "answered", value: "B" }, closed: null });
  assert.deepEqual(afterMessage(watch, { ...good, source: {} }, frame, ["answered"], 2).send, null, "another window");
  assert.deepEqual(afterMessage(watch, { ...good, origin: "https://sandbox.home" }, frame, ["answered"], 3).send, null, "not sandboxed");
  assert.deepEqual(afterMessage(watch, { ...good, data: { hub: "page", v: 1, type: "next" } }, frame, ["answered"], 4).send, null, "not declared");
  assert.deepEqual(afterMessage(watch, { ...good, data: { ...good.data, value: "<b>hi</b>" } }, frame, ["answered"], 5).send, null);
  assert.equal(watch.rate.dropped, 2, "messages from elsewhere aren't the page's, so they aren't counted against it");
  assert.deepEqual(answerFor(shown(), { type: "answered", value: "B" }), { from: "claude-code", id: "good-page", answer: { type: "page", message: "answered", value: "B" } });
  assert.deepEqual(answerFor(shown(), { type: "done", value: null }), { from: "claude-code", id: "good-page", answer: { type: "page", message: "done" } });
});

/**
 * @returns {{ deps: import("./claude-page.js").FrameDeps, made: any[], appended: any[], sent: any[], closed: string[], timers: { work: () => void, ms: number, cancelled: boolean }[], win: any, doc: any, clock: { now: number } }}
 */
function fakes(focusBack = true) {
  /** @type {any[]} */
  const made = [];
  /** @type {any[]} */
  const appended = [];
  /** @type {any[]} */
  const sent = [];
  /** @type {string[]} */
  const closed = [];
  /** @type {{ work: () => void, ms: number, cancelled: boolean }[]} */
  const timers = [];
  const clock = { now: 1_000 };
  const doc = {
    activeElement: null,
    createElement(/** @type {string} */ tag) {
      /** @type {Record<string, () => void>} */
      const listeners = {};
      const frame = { tag, order: /** @type {string[]} */ ([]), attributes: /** @type {Record<string, string>} */ ({}), classes: /** @type {string[]} */ ([]), removed: false, blurred: 0, contentWindow: { posted: 0, postMessage() { this.posted += 1; } }, listeners, setAttribute(/** @type {string} */ name, /** @type {string} */ value) { this.order.push(name); this.attributes[name] = value; }, addEventListener(/** @type {string} */ type, /** @type {() => void} */ listener) { listeners[type] = listener; }, remove() { this.removed = true; }, blur() { this.blurred += 1; }, classList: { add: (/** @type {string} */ name) => frame.classes.push(name) } };
      made.push(frame);
      return frame;
    },
  };
  /** @type {Record<string, (event: any) => void>} */
  const listeners = {};
  const win = { focused: 0, listeners, location: { origin: "https://hub.home" }, addEventListener(/** @type {string} */ type, /** @type {(event: any) => void} */ listener) { listeners[type] = listener; }, focus() { this.focused += 1; } };
  const deps = /** @type {any} */ ({ holder: { append: (/** @type {any} */ frame) => appended.push(frame) }, doc, win, focusBack, send: (/** @type {any} */ page, /** @type {any} */ message) => sent.push([page.id, message]), closed: (/** @type {any} */ _page, /** @type {string} */ why) => closed.push(why), now: () => clock.now, later: (/** @type {() => void} */ work, /** @type {number} */ ms) => { const one = { work, ms, cancelled: false }; timers.push(one); return one; }, cancel: (/** @type {any} */ one) => { if (one) one.cancelled = true; } });
  return { deps, made, appended, sent, closed, timers, win, doc, clock };
}

test("a page is framed only inside https://hub.home, the one hub the sandbox's own policy lets hold it, so under the server's own name no frame is made and the screen says why", () => {
  assert.equal(hubOrigin, "https://hub.home");
  assert.match(readFileSync(new URL("../api/src/modules/canvas/page-routes.ts", import.meta.url), "utf8"), /^export const hubOrigin = "https:\/\/hub\.home";$/m, "the same origin the API names in the sandbox's frame-ancestors");
  assert.equal(framesHere("https://hub.home"), true);
  for (const elsewhere of ["https://your-server", "http://hub.home", "https://hub.home:8443", "https://sandbox.home", "null", ""]) assert.equal(framesHere(elsewhere), false, elsewhere);
  assert.equal(notHereWords, "This page can't open on this screen: pages from Claude open only at hub.home, and this screen reaches the hub by the server's own name.");
  const { deps, made, appended, timers, win } = fakes();
  win.location.origin = "https://your-server";
  const frame = createPageFrame(deps);
  frame.open(shown(), 1_000);
  assert.deepEqual([made.length, appended.length, timers.length, frame.page()], [0, 0, 0, null], "nothing is made, so the screen never even looks the sandbox's name up");
});

test("the frame is made once per address, its rules set before it's put in, and the wall never posts anything into it", () => {
  const { deps, made, appended, timers } = fakes();
  const frame = createPageFrame(deps);
  frame.open(shown({ seconds: 30 }), 1_000);
  assert.equal(made.length, 1);
  assert.deepEqual(made[0].order, ["sandbox", "allow", "referrerpolicy", "csp", "width", "height", "src"]);
  assert.deepEqual(appended, [made[0]], "appended after every attribute is set");
  assert.deepEqual(made[0].classes, ["cp-frame"]);
  assert.equal(timers[0]?.ms, 30_000);
  frame.open(shown({ seconds: 30 }), 1_000);
  assert.equal(made.length, 1, "the same page again keeps its frame");
  frame.open(shown({ src: `https://sandbox.home/p/${"f".repeat(24)}` }), 2_000);
  assert.equal(made.length, 2);
  assert.ok(made[0].removed && timers[0]?.cancelled, "a new version replaces the old frame and its timer");
  frame.open(shown({ src: "https://evil.example/p/x" }), 3_000);
  assert.equal(made.length, 2, "a bad address makes no frame");
  assert.equal(frame.page(), null);
  assert.ok(made.every((one) => one.contentWindow.posted === 0));
});

test("the frame tears itself down on a second load and when its own timer runs out, and Back removes it without asking the page", () => {
  const second = fakes();
  const one = createPageFrame(second.deps);
  one.open(shown(), 1_000);
  second.made[0].listeners.load();
  assert.deepEqual([second.made[0].removed, second.closed], [false, []]);
  second.made[0].listeners.load();
  assert.deepEqual([second.made[0].removed, second.closed], [true, ["loaded again"]]);
  assert.equal(one.page(), null);
  const timed = fakes();
  const two = createPageFrame(timed.deps);
  two.open(shown({ seconds: 5 }), 1_000);
  timed.timers[0]?.work();
  assert.deepEqual([timed.made[0].removed, timed.closed], [true, ["time"]]);
  const ticked = fakes();
  const three = createPageFrame(ticked.deps);
  three.open(shown({ seconds: 5 }), 1_000);
  three.tick(5_999);
  assert.equal(ticked.made[0].removed, false);
  three.tick(6_000);
  assert.deepEqual([ticked.made[0].removed, ticked.closed], [true, ["time"]], "the render loop checks the time too");
  const back = fakes();
  const four = createPageFrame(back.deps);
  four.open(shown(), 1_000);
  four.close();
  assert.deepEqual([back.made[0].removed, back.closed, back.timers[0]?.cancelled], [true, [], true]);
});

test("the frame's messages are checked against the frame's own window, sent on, and a noisy page is removed", () => {
  const { deps, made, sent, closed, win } = fakes();
  const frame = createPageFrame(deps);
  frame.open(shown(), 1_000);
  const from = made[0].contentWindow;
  win.listeners.message({ source: from, origin: "null", data: { hub: "page", v: 1, type: "done", value: 3 } });
  win.listeners.message({ source: {}, origin: "null", data: { hub: "page", v: 1, type: "done" } });
  assert.deepEqual(sent, [["good-page", { type: "done", value: 3 }]]);
  for (let i = 0; i < 20; i++) win.listeners.message({ source: from, origin: "null", data: { hub: "page", v: 2 } });
  assert.deepEqual([made[0].removed, closed], [true, ["noisy"]]);
  win.listeners.message({ source: from, origin: "null", data: { hub: "page", v: 1, type: "done" } });
  assert.equal(sent.length, 1, "nothing once it's gone");
});

test("on the wall the page can never keep the keyboard, so the wall's own Back and pointer keys always work", () => {
  const { deps, made, win, doc } = fakes(true);
  const frame = createPageFrame(deps);
  frame.open(shown(), 1_000);
  doc.activeElement = made[0];
  win.listeners.blur({});
  assert.deepEqual([made[0].blurred, win.focused], [1, 1]);
  frame.tick(2_000);
  assert.deepEqual([made[0].blurred, win.focused], [2, 2], "and on every tick");
  doc.activeElement = null;
  win.listeners.blur({});
  frame.tick(3_000);
  assert.deepEqual([made[0].blurred, win.focused], [2, 2], "only when the frame took it");
});

test("on the phone the frame leaves the keyboard to the page, so a page's keys work there", () => {
  const { deps, made, win, doc, timers } = fakes(false);
  const frame = createPageFrame(deps);
  assert.deepEqual(Object.keys(win.listeners), ["message"], "no blur listener at all");
  frame.open(shown(), 1_000);
  doc.activeElement = made[0];
  frame.tick(2_000);
  assert.deepEqual([made[0].blurred, win.focused, timers.length], [0, 0, 1], "the tick never takes it back either; the only timer is the page's own");
});

test("the frame's words: never Kept unless the hub said so, the page's kind and maker, and nothing shown to guests that's private", () => {
  assert.equal(keptNote(200, {}), "Kept. It's in your pages on the phone.");
  assert.equal(keptNote(200, { already: true }), "It's kept already.");
  for (const status of [0, 403, 404, 409, 500, 503]) assert.match(keptNote(status, null), /^Not kept/, String(status));
  assert.deepEqual([kindName("lesson"), kindName("toy"), kindName("explainer"), senderName("jarvis"), senderName("claude-code")], ["A lesson", "A toy", "An explainer", "Jarvis", "Claude Code"]);
  assert.equal(hiddenFromGuests(shown({ private: true }), "guest"), true);
  assert.equal(hiddenFromGuests(shown({ private: true }), "normal"), false);
  assert.equal(hiddenFromGuests(shown(), "guest"), false);
  assert.equal(hiddenFromGuests(null, "guest"), false);
  const watch = newWatch(shown({ seconds: 100 }), 0);
  assert.deepEqual(frameView(shown({ seconds: 100 }), watch, { note: "", kept: false }, 25_000), { title: "A good page", kind: "A toy", who: "Made by Claude Code", summary: "Something to poke at.", sources: "Sources: example.org", kept: false, note: "", leftShare: 0.75 });
  assert.equal(frameView(shown({ state: "kept" }), watch, { note: "", kept: false }, 0).kept, true);
  assert.equal(frameScale(1200, 540), 1, "the wall's box, as wall-claude-page.css draws it");
  assert.equal(frameScale(1128, 508), 0.94);
  assert.equal(frameScale(360, Number.POSITIVE_INFINITY), 0.3);
  assert.equal(frameScale(2400, 1080), 1, "never bigger than the box");
  assert.equal(frameScale(0, 100), 0);
});
