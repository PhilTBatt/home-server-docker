// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hubDownSays } from "./settings-view.js";
import { axisRatio, movePath, requestFor, sendGapMs, showTrackpad, statusWords, strokeOf, swipeLeastPx, swipeMostMs, swipeMoves, tapMostMs, tapMostPx } from "./trackpad.js";

test("a stroke is left, right, up, down, a tap or nothing: long enough, quick enough and clearly along one axis", () => {
  assert.deepEqual([strokeOf(-80, 5, 200), strokeOf(80, -5, 200), strokeOf(5, -80, 200), strokeOf(-5, 80, 200)], ["left", "right", "up", "down"]);
  assert.deepEqual([strokeOf(0, 0, 100), strokeOf(tapMostPx, -tapMostPx, tapMostMs)], ["tap", "tap"]);
  assert.equal(strokeOf(tapMostPx + 1, 0, 100), null, "more than a tap, less than a swipe");
  assert.equal(strokeOf(0, 0, tapMostMs + 1), null, "a long press isn't a tap");
  assert.deepEqual([strokeOf(-(swipeLeastPx - 1), 0, 200), strokeOf(-swipeLeastPx, 0, 200)], [null, "left"]);
  assert.deepEqual([strokeOf(0, swipeLeastPx - 1, 200), strokeOf(0, swipeLeastPx, 200)], [null, "down"]);
  assert.deepEqual([strokeOf(-100, 0, swipeMostMs), strokeOf(-100, 0, swipeMostMs + 1)], ["left", null], "a slow drag isn't a swipe");
  assert.deepEqual([strokeOf(60, 60, 200), strokeOf(90, 60, 200), strokeOf(91, 60, 200), strokeOf(60, 91, 200)], [null, null, "right", "down"], `a diagonal is nothing: one way has to be more than ${axisRatio} times the other`);
  for (const [dx, dy, ms] of [[Number.NaN, 0, 100], [0, Number.POSITIVE_INFINITY, 100], [-80, 0, Number.NaN], [-80, 0, -1]]) assert.equal(strokeOf(dx, dy, ms), null);
});

test("each swipe sends one move the hub knows, and a tap or nothing sends nothing", () => {
  assert.deepEqual(swipeMoves, { left: "next", right: "previous", up: "up", down: "close" });
  assert.deepEqual(requestFor("left"), { path: "/api/wall/page/move", body: { move: "next", by: "wand" } });
  assert.deepEqual([requestFor("right")?.body.move, requestFor("up")?.body.move, requestFor("down")?.body.move], ["previous", "up", "close"]);
  assert.deepEqual([requestFor("tap"), requestFor(null)], [null, null], "a tap does nothing yet");
  const api = readFileSync(new URL("../api/src/modules/wall/moves.ts", import.meta.url), "utf8");
  const known = /export const moves = \[([^\]]*)\] as const;/.exec(api)?.[1].split(",").map((one) => one.trim().replace(/"/g, ""));
  assert.deepEqual([...Object.values(swipeMoves), "nexttab", "previoustab"].sort(), [...(known ?? [])].sort(), "the phone's four swipes are the hub's moves, but for the two that go along a page's tabs, which are said");
  const phrases = /export const movePhrases[^=]*= \{([^}]*)\}/.exec(api)?.[1] ?? "";
  for (const move of Object.values(swipeMoves)) assert.match(phrases, new RegExp(`\\b${move}: "[a-z-]+"`), `${move} is tied to a phrase Jarvis knows`);
  assert.equal(movePath, "/api/wall/page/move");
});

test("the card says what happened in plain words, and outside text is cut short", () => {
  assert.equal(statusWords("next", 200, { move: "next", open: "weather", title: "The weather" }), "The weather");
  assert.equal(statusWords("up", 200, { move: "up", open: "pages" }), "Up a level.");
  assert.equal(statusWords("next", 200, { move: "next", phrase: "show-next", show: { name: "Visual", page: { id: "sky", title: "The night sky" } } }), "The night sky", "a slideshow step names the page it went to");
  assert.deepEqual([statusWords("next", 200, {}), statusWords("previous", 200, null)], ["Next.", "Previous."]);
  assert.deepEqual([statusWords("close", 200, { back: true }), statusWords("close", 200, { back: false })], ["Closed.", "Nothing was open."]);
  assert.equal(statusWords("next", 200, { ended: true }), "That was the last one in the slideshow.");
  assert.equal(statusWords("up", 409, { error: "That's the top: every page is already on the wall" }), "That's the top: every page is already on the wall");
  assert.equal(statusWords("up", 409, "<html>"), "Nothing to move to.");
  assert.deepEqual([statusWords("up", 401, null), statusWords("up", 403, null), statusWords("up", 404, null), statusWords("up", 502, null)], ["Log in on the hub page again.", "That one's private while the hub is in guest mode.", "The trackpad is switched off on the hub.", hubDownSays]);
  assert.deepEqual([statusWords("up", 503, null), statusWords("up", 504, null), statusWords("up", 500, null)], [hubDownSays, hubDownSays, "The hub replied 500."], "a hub that's restarting is called that, and anything else still gives its number");
  assert.equal(hubDownSays, "The hub isn't answering just now. It may be restarting, so try again in a minute.");
  assert.equal(statusWords("next", 200, { title: "x".repeat(500) }).length, 60);
  assert.equal(statusWords("up", 409, { error: "y".repeat(500) }).length, 120);
});

test("the card starts hidden, the pad takes the swipe away from the page, and the script draws with textContent and sends only from a finished swipe", () => {
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<section id="trackpad-card" class="card" aria-labelledby="trackpad-heading" hidden>/);
  for (const id of ["trackpad-heading", "trackpad-pad", "trackpad-status"]) assert.ok(index.includes(`id="${id}"`), id);
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const pad = /\.trackpad-pad \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(pad, /touch-action: none;/, "or the page would scroll and pull to refresh under the finger");
  assert.match(pad, /margin: 0 8px;/, "kept off the screen's edge, where a sideways swipe is the browser's own back");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showTrackpad\(features\.trackpad === true\);/);
  const script = readFileSync(new URL("./trackpad.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.deepEqual([...script.matchAll(/fetch\(([^,)]*)/g)].map(([, asked]) => asked), ["asked.path"], "one request, the one requestFor made");
  assert.match(script, /if \(asked === null \|\| busy \|\| event\.timeStamp - last < sendGapMs\) return;/, "nothing is sent for a tap, while one is out, or right after another");
  assert.match(script, /pad\.addEventListener\("pointerdown", \(event\) => \{\n    if \(!event\.isPrimary\) return;/, "a second finger starts nothing");
  assert.match(script, /pad\.addEventListener\("pointercancel", \(\) => \{\n    down = null;/, "a touch the browser takes away is forgotten");
  assert.match(script, /if \(down === null \|\| event\.pointerId !== down\.id\) return;/, "only the finger that went down ends the swipe");
  assert.match(script, /\.\.\.\(typeof AbortSignal\.timeout === "function" \? \{ signal: AbortSignal\.timeout\(sendMostMs\) \} : \{\}\)/, "a stalled send gives up, so the pad can't stay locked, and a browser too old for that still sends");
  assert.match(script, /pad\.setPointerCapture\(event\.pointerId\);/, "the pad keeps the finger even if it leaves the box");
  assert.match(script, /const began = down;\n    down = null;/, "a finished touch is forgotten before anything is sent");
  assert.match(script, /\} finally \{\n      busy = false;\n    \}/, "and the pad is free again whatever the hub said");
  assert.match(script, /error\.name === "TimeoutError" \? "The hub didn't answer in time\. Look at the wall to see whether it moved\."/, "a send that timed out isn't called a failure to reach the hub");
  assert.doesNotMatch(index, /id="trackpad-pad"[^>]*role=/, "the pad claims no role it doesn't keep");
  assert.deepEqual(script.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)/.test(line)), [], "no comments but the type check line");
});

test("on a stand-in page the pad keeps the finger it was given, forgets a finished touch before it sends, sends one move at a time, and is free again whether the hub answers, can't be reached or is too slow", async () => {
  const saved = { fetch: globalThis.fetch, document: globalThis.document };
  /** @type {Record<string, (event: object) => unknown>} */
  const handlers = {};
  /** @type {number[]} */
  const kept = [];
  const card = { hidden: true };
  const status = { textContent: "" };
  const pad = { addEventListener: (/** @type {string} */ kind, /** @type {(event: object) => unknown} */ done) => void (handlers[kind] = done), setPointerCapture: (/** @type {number} */ id) => void kept.push(id) };
  /** @type {Record<string, object>} */
  const parts = { "trackpad-card": card, "trackpad-pad": pad, "trackpad-status": status };
  /** @type {{ path: string, method: string | undefined, body: unknown }[]} */
  const sent = [];
  /** @type {((answer: Response | Error) => void)[]} */
  const answers = [];
  globalThis.document = /** @type {Document} */ (/** @type {unknown} */ ({ getElementById: (/** @type {string} */ id) => parts[id] ?? null }));
  globalThis.fetch = /** @type {typeof fetch} */ (
    (path, init) => {
      sent.push({ path: String(path), method: init?.method, body: JSON.parse(String(init?.body)) });
      return new Promise((resolve, reject) => answers.push((answer) => (answer instanceof Error ? reject(answer) : resolve(answer))));
    }
  );
  try {
    showTrackpad(false);
    assert.deepEqual([card.hidden, Object.keys(handlers)], [true, []], "switched off, the card stays hidden and the pad listens to nothing");
    showTrackpad(true);
    showTrackpad(true);
    assert.equal(card.hidden, false);
    const finger = (/** @type {string} */ kind, /** @type {{ x: number, at: number, id?: number, isPrimary?: boolean }} */ where) => handlers[kind]({ isPrimary: where.isPrimary ?? true, pointerId: where.id ?? 7, clientX: where.x, clientY: 0, timeStamp: where.at });
    finger("pointerdown", { x: 200, at: 1000, id: 9, isPrimary: false });
    assert.deepEqual(kept, [], "a second finger is given nothing");
    finger("pointerdown", { x: 200, at: 1000 });
    assert.deepEqual(kept, [7], "the pad keeps the finger that went down, even if it leaves the box");
    const first = finger("pointerup", { x: 100, at: 1200 });
    assert.deepEqual(sent, [{ path: movePath, method: "POST", body: { move: "next", by: "wand" } }]);
    finger("pointerdown", { x: 100, at: 1300 });
    void finger("pointerup", { x: 200, at: 1300 + sendGapMs + 200 });
    assert.equal(sent.length, 1, "while one move is out, another swipe sends nothing");
    answers[0](Response.json({ move: "next", open: "weather", title: "The weather" }));
    await first;
    assert.equal(status.textContent, "The weather");
    finger("pointerdown", { x: 100, at: 3000 });
    const second = finger("pointerup", { x: 200, at: 3200 });
    assert.deepEqual(sent.map((one) => one.body), [{ move: "next", by: "wand" }, { move: "previous", by: "wand" }], "after an answer the pad is free again");
    answers[1](new Error("offline"));
    await second;
    assert.equal(status.textContent, "Couldn't reach the hub.");
    void finger("pointerup", { x: 200, at: 3200 + sendGapMs + 100 });
    assert.equal(sent.length, 2, "the finished touch was forgotten, so a lift with no touch before it sends nothing");
    finger("pointerdown", { x: 200, at: 5000 });
    const third = finger("pointerup", { x: 100, at: 5200 });
    assert.equal(sent.length, 3, "after a send that failed the pad is free again");
    answers[2](Object.assign(new Error("too slow"), { name: "TimeoutError" }));
    await third;
    assert.equal(status.textContent, "The hub didn't answer in time. Look at the wall to see whether it moved.");
    finger("pointerdown", { x: 200, at: 7000 });
    const fourth = finger("pointerup", { x: 100, at: 7200 });
    assert.equal(sent.length, 4, "and after one that timed out");
    answers[3](new Response("<html>", { status: 502 }));
    await fourth;
    assert.equal(status.textContent, hubDownSays);
    assert.deepEqual(kept, [7, 7, 7, 7, 7], "one finger kept for each touch that went down");
  } finally {
    globalThis.fetch = saved.fetch;
    globalThis.document = saved.document;
  }
});
