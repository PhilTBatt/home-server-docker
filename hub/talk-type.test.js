// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { readyWords, typeReady } from "./ready-words.js";
import { talkAsleep, talkReady } from "./shortcuts.js";
import { mostWritten, yesOrNo } from "./talk-type.js";

const id = "00000000000000a1";
const at = `/api/talk/${id}`;
const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");

/** @param {Record<string, unknown>} more */
const viewOf = (more) => ({ id, state: "waiting", heard: null, text: null, question: null, asks: 0, voiceComing: false, voice: false, voices: 0, ...more });

/**
 * @param {Record<string, any>} [replies]
 * @param {Record<string, unknown>} [status]
 */
async function typingPage(replies = {}, status = { jarvis: true, types: true }) {
  const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": status, "POST /api/talk/typed": () => replied(202, { id }), [at]: viewOf({}), ...replies } });
  page.byId("talk-sheet").hidden = false;
  const write = (/** @type {string} */ words) => {
    page.byId("talk-type-text").value = words;
    page.byId("talk-type-text").dispatchEvent(pageEvent("input"));
  };
  const press = async (/** @type {Record<string, unknown>} */ more = {}) => {
    page.byId("talk-type-text").dispatchEvent(pageEvent("keydown", { key: "Enter", ...more }));
    await page.settle();
  };
  return { ...page, write, press, sent: () => page.asks.filter((one) => one.path === "/api/talk/typed").map((one) => one.body) };
}

test("the box is there only while the hub says Jarvis reads what's typed, and holds what the hub takes", async () => {
  assert.match(readFileSync(new URL("../api/src/modules/talk/desk.ts", import.meta.url), "utf8"), new RegExp(`mostWrittenChars = ${mostWritten};`));
  for (const status of [{ jarvis: true }, { jarvis: false, types: true }]) assert.equal((await typingPage({}, status)).shown("talk-type"), false, JSON.stringify(status));
  const page = await typingPage();
  assert.deepEqual([page.shown("talk-type"), Number(page.byId("talk-type-text").maxLength), page.byId("talk-type-send").disabled], [true, mostWritten, true]);
  page.write("  ");
  assert.equal(page.byId("talk-type-send").disabled, true, "nothing to send");
  page.write("hello");
  assert.equal(page.byId("talk-type-send").disabled, false);
});

test("Enter sends what he typed as his words and empties the box, and what Jarvis heard and answered shows like any other", async () => {
  const page = await typingPage({ [at]: viewOf({ state: "answered", heard: "set your volume to 80", text: "My volume's 80." }) });
  page.write(" set your volume to 80 ");
  await page.press({ isComposing: true });
  await page.press({ shiftKey: true });
  assert.deepEqual(page.sent(), [], "a word still being made, or a new line, sends nothing");
  await page.press();
  assert.deepEqual([page.sent(), page.byId("talk-type-text").value, page.byId("talk-type-send").disabled], [[{ text: "set your volume to 80" }], "", true]);
  await page.pass(1_000);
  assert.deepEqual([page.text("talk-heard"), page.text("talk-answer")], ["set your volume to 80", "My volume's 80."]);
});

test("words that couldn't be sent stay in the box, with why, and a second press while they're going sends nothing more", async () => {
  const page = await typingPage({ "POST /api/talk/typed": () => replied(409, { error: "3 recordings are already waiting for Jarvis" }) });
  page.write("hello");
  await page.press();
  assert.deepEqual([page.text("talk-status"), page.byId("talk-type-text").value], ["Couldn't send it: 3 recordings are already waiting for Jarvis.", "hello"]);
  page.replies["POST /api/talk/typed"] = offline;
  await page.press();
  assert.deepEqual([page.text("talk-status"), page.byId("talk-type-text").value, page.byId("talk-type-send").disabled], ["Couldn't reach the API.", "hello", false]);
  /** @type {(reply: unknown) => void} */
  let let_go = () => {};
  page.replies["POST /api/talk/typed"] = () => new Promise((done) => void (let_go = done));
  const before = page.sent().length;
  await page.press();
  await page.press();
  assert.equal(page.sent().length, before + 1);
  page.write("hello again");
  let_go(replied(202, { id }));
  await page.settle();
  assert.equal(page.byId("talk-type-text").value, "hello again", "what he's typed since is kept");
});

test("a question he's still asking stays up when other words can't be sent, and says why beside it", async () => {
  const page = await typingPage({ [at]: viewOf({ state: "asking", heard: "lock up", question: "Lock it?", asks: 2 }) });
  page.write("lock up");
  await page.press();
  await page.pass(1_000);
  page.replies["POST /api/talk/typed"] = offline;
  page.write("which door");
  await page.press();
  await page.pass(1_000);
  assert.deepEqual([page.shown("talk-asking"), page.text("talk-status"), page.byId("talk-type-text").value], [true, "Couldn't reach the API. Jarvis needs a yes or no first:", "which door"]);
});

test("closing the box while words are on their way doesn't bring it back up when they land", async () => {
  /** @type {(reply: unknown) => void} */
  let land = () => {};
  const page = await typingPage({ "POST /api/talk/typed": () => new Promise((done) => void (land = done)) });
  page.write("hello");
  await page.press();
  await page.click("talk-close");
  land(replied(202, { id }));
  await page.settle();
  await page.pass(1_500);
  assert.deepEqual([page.shown("talk-sheet"), page.asked(at), page.byId("talk-type-text").value], [false, 0, ""], "they went, so they aren't kept to send twice");
});

test("the box says to type only when there's a box to type in", async () => {
  assert.deepEqual([readyWords(true, true), readyWords(false, true), readyWords(false, false)], [talkAsleep, typeReady, talkReady]);
  const open = async (/** @type {Record<string, unknown>} */ status) => (await openPage({ features: { talk: true }, replies: { "/api/talk/status": status }, hash: "#talk" })).text("talk-status");
  assert.deepEqual([await open({ jarvis: true, types: true }), await open({ jarvis: true })], [typeReady, talkReady]);
});

test("yes or no typed while Jarvis is asking answers that question, and any other words are a new one", async () => {
  assert.deepEqual(["Yes", " no. ", "YES!", "yes please", "nope", "", "no thanks"].map(yesOrNo), [true, false, true, null, null, null, null]);
  const asking = viewOf({ state: "asking", heard: "lock up", question: "Lock it?", asks: 2 });
  const page = await typingPage({ [at]: asking, [`${at}/answer`]: { done: true } });
  page.write("yes");
  await page.press();
  assert.deepEqual(page.sent(), [{ text: "yes" }], "with nothing asked, yes is just what he said");
  await page.pass(1_000);
  assert.equal(page.shown("talk-asking"), true);
  page.write("No.");
  await page.press();
  assert.deepEqual([page.asks.filter((one) => one.path === `${at}/answer`).map((one) => one.body), page.sent().length, page.byId("talk-type-text").value], [[{ yes: false, asks: 2 }], 1, ""]);
});

test("an answer to something typed waits quietly with a Play button, and plays aloud only when that's pressed", async () => {
  let started = 0;
  class Sound {
    state = "running";
    currentTime = 0;
    destination = {};
    async resume() {}
    async decodeAudioData() {
      return { duration: 1 };
    }
    createBufferSource() {
      return { connect: () => {}, start: () => void (started += 1), stop: () => {}, addEventListener: () => {} };
    }
  }
  const held = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  Object.defineProperty(globalThis, "AudioContext", { value: Sound, configurable: true, writable: true });
  try {
    const page = await typingPage({ [at]: viewOf({ state: "answered", text: "One. Two.", voiceComing: true }), [`${at}/voice?part=0`]: {}, [`${at}/voice?part=1`]: {} });
    page.write("hello");
    await page.press();
    await page.pass(1_000);
    assert.equal(page.text("talk-status"), "", "it doesn't say a voice is coming");
    page.replies[at] = viewOf({ state: "answered", text: "One. Two.", voice: true, voices: 2 });
    await page.pass(1_500);
    assert.deepEqual([started, page.shown("talk-play"), page.text("talk-play")], [0, true, "Play"]);
    await page.click("talk-play");
    assert.deepEqual([started, page.text("talk-play")], [2, "Stop"]);
  } finally {
    if (held === undefined) Reflect.deleteProperty(globalThis, "AudioContext");
    else Object.defineProperty(globalThis, "AudioContext", held);
  }
});

test("closing the box keeps what he was typing, logging out clears it, and guests never see it", async () => {
  const page = await typingPage({ "/api/auth/logout": { ok: true }, "/api/mode": { mode: "normal", until: null, by: "phone" } });
  page.write("half a thought");
  await page.click("talk-close");
  assert.deepEqual([page.shown("talk-sheet"), page.byId("talk-type-text").value], [false, "half a thought"]);
  await page.click("logout");
  assert.equal(page.byId("talk-type-text").value, "");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /closeTalk\(\);\n\s+typeBox\.forget\(\);\n\s+emailPage\.forget\(\);\n\s+dropWifi\(\);\n\s+\}\n\s+return;/, "nor does logging this phone out from the list of devices");
  assert.match(app, /function hushTalk\(why\) \{\n  typeBox\.offer\(false\);/);
});

test("the box makes way for a photo's own box and for thinking out loud", () => {
  const rule = [...style.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, names]) => names.includes(".talk-sheet.thinks:not(.think-over) .talk-type"));
  assert.match(rule?.[1] ?? "", /\.talk-sheet:has\(\.photo-in:not\(\[hidden\]\)\) \.talk-type/);
  assert.match(rule?.[2] ?? "", /display: none;/);
});

test("a question's Yes and No aren't under the box while the keyboard is up", () => {
  assert.match(style, /@media \(max-height: 640px\) \{\s*\.talk-sheet:has\(#talk-asking:not\(\[hidden\]\), #talk-taps:not\(\[hidden\]\)\) \.talk-foot \{\s*position: static;/);
});
