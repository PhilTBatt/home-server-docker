// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loginGoneText, saysLoginGone } from "./login-watch.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { featuresRetry, featuresRetryMs } from "./open-retry.js";
import { isDealPageReply } from "./deals-worth.js";
import { featuresOf, fixture, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied, silent } from "./page-rig.js";

const talkId = "00000000000000a1";
const talkPath = `/api/talk/${talkId}`;

/**
 * @param {Record<string, unknown>} more
 */
function talkView(more) {
  return { id: talkId, state: "waiting", heard: null, text: null, question: null, asks: 0, voiceComing: false, voice: false, voices: 0, ...more };
}

/**
 * @param {Record<string, unknown>} [replies]
 */
async function talkingPage(replies = {}) {
  const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, taps: false, notMe: true }, "/api/talk/not-me": () => replied(202, { id: talkId }), [talkPath]: talkView({}), ...replies } });
  page.byId("talk-sheet").hidden = false;
  await page.click("talk-not-me");
  return page;
}

test("the page opens with every switch on, off, and in between, and nothing it looks up or draws throws", async () => {
  for (const how of /** @type {const} */ (["none", "few", "most", "all"])) {
    const page = await openPage({ features: featuresOf(how), replies: pageReplies() });
    assert.equal(page.shown("login-view"), false, how);
    assert.equal(page.shown("dashboard"), true, how);
    await page.pass(31_000);
    assert.equal(page.text("switches").includes("Couldn't"), false, how);
  }
});

test("a gap in the network while Jarvis is thinking isn't the end of it: the page keeps looking, slower, and his answer still comes", async () => {
  const page = await talkingPage();
  await page.pass(700);
  page.replies[talkPath] = offline;
  await page.pass(5_000);
  assert.equal(page.text("talk-status"), "Waiting for Jarvis to pick it up...", "a gap this short isn't worth saying");
  await page.pass(5_000);
  assert.match(page.text("talk-status"), /^Couldn't reach the API\. Still trying\.\.\.$/);
  page.forget();
  await page.pass(60_000);
  assert.ok(page.asked(talkPath) >= 5 && page.asked(talkPath) <= 8, `looked ${page.asked(talkPath)} times in a minute`);
  page.replies[talkPath] = talkView({ state: "answered", heard: "that wasn't me", text: "Marked." });
  await page.pass(10_500);
  assert.equal(page.text("talk-answer"), "Marked.");
  page.forget();
  await page.pass(30_000);
  assert.equal(page.asked(talkPath), 0, "an answer is the end");
});

test("Yes and No stay up and work through a gap, and go whenever the page stops looking: at a 404, and at the 7 minutes", async () => {
  const asking = talkView({ state: "asking", question: "Turn the projector off?", asks: 1 });
  const page = await talkingPage({ [talkPath]: asking, [`${talkPath}/answer`]: { ok: true } });
  await page.pass(700);
  assert.equal(page.shown("talk-yes"), true);
  page.replies[talkPath] = offline;
  await page.pass(20_000);
  assert.equal(page.shown("talk-yes"), true, "he's still waiting for it");
  await page.click("talk-yes");
  assert.deepEqual(page.asks.filter((one) => one.path === `${talkPath}/answer`).map((one) => one.body), [{ yes: true, asks: 1 }]);

  const gone = await talkingPage({ [talkPath]: asking });
  await gone.pass(700);
  gone.replies[talkPath] = () => replied(404, { error: "no such recording" });
  gone.forget();
  await gone.pass(20_000);
  assert.equal(gone.asked(talkPath), 1, "a 404 stops it at once");
  assert.equal(gone.shown("talk-asking"), false);
  assert.match(gone.text("talk-status"), /no such recording/);

  const late = await talkingPage({ [talkPath]: asking });
  await late.pass(700);
  late.replies[talkPath] = offline;
  await late.pass(7 * 60_000 + 11_000, 2_000);
  assert.equal(late.shown("talk-asking"), false);
  assert.equal(late.text("talk-status"), "Stopped waiting: Jarvis took longer than 7 minutes.");
  late.forget();
  await late.pass(60_000);
  assert.equal(late.asked(talkPath), 0);
});

test("a line a load left is cleared by the next good load, and a line something else wrote is kept", async () => {
  const line = /** @type {HTMLElement} */ (/** @type {unknown} */ ({ textContent: "", closest: () => null }));
  sayLoad(line, "Couldn't reach the API.");
  clearLoad(line);
  assert.equal(line.textContent, "");
  sayLoad(line, "Couldn't reach the API.");
  line.textContent = "Couldn't cancel it: no.";
  clearLoad(line);
  assert.equal(line.textContent, "Couldn't cancel it: no.");
  clearLoad(line);
  assert.equal(line.textContent, "Couldn't cancel it: no.");
});

test("when the hub comes back, no card on any tab still says it couldn't be reached", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const said = () => page.page.querySelectorAll("p, li").filter((/** @type {any} */ one) => /^Couldn't/.test(one.textContent) && page.reachable(one)).map((/** @type {any} */ one) => `${one.id || one.parentElement.id}: ${one.textContent}`);
  const round = async () => {
    await page.tour(() => page.pass(6 * 60_000, 10_000));
    await page.click("tab-button-home");
    await page.pass(11 * 60_000, 10_000);
  };
  await round();
  assert.deepEqual(said(), []);
  const good = { ...page.replies };
  for (const path of Object.keys(good)) page.replies[path] = offline;
  await round();
  assert.ok(said().length >= 9, "cards say so while it's away");
  Object.assign(page.replies, good);
  await round();
  assert.deepEqual(said(), []);
});

test("a whole answer out loud can be stopped and the words stay up, with the rest kept for Play again", async () => {
  /** @type {{ stopped: boolean, end: () => void }[]} */
  const sounds = [];
  class Sound {
    constructor() {
      this.state = "running";
      this.currentTime = 0;
      this.destination = {};
    }

    resume() {
      return Promise.resolve();
    }

    decodeAudioData() {
      return Promise.resolve({ duration: 20 });
    }

    createBufferSource() {
      /** @type {(() => void)[]} */
      const ended = [];
      const sound = { stopped: false, end: () => ended.forEach((work) => work()) };
      sounds.push(sound);
      return { connect: () => {}, start: () => {}, stop: () => ((sound.stopped = true), void setImmediate(sound.end)), addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => ended.push(work) };
    }
  }
  const held = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  Object.defineProperty(globalThis, "AudioContext", { value: Sound, configurable: true, writable: true });
  try {
    const words = "One. Two. Three.";
    const answer = (/** @type {number} */ voices, /** @type {boolean} */ voiceComing) => talkView({ state: "answered", text: words, voice: voices > 0, voices, voiceComing });
    const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, taps: true, notMe: false }, "/api/talk/answers": { taps: true, key: "ab".repeat(8), answers: ["Yes", "No"] }, "/api/talk/tap": () => replied(202, { id: talkId }), [talkPath]: answer(1, true), [`${talkPath}/voice?part=0`]: {}, [`${talkPath}/voice?part=1`]: {}, [`${talkPath}/voice?part=2`]: {} } });
    await page.pass(3_000);
    page.page.dispatchEvent(pageEvent("pointerup"));
    await page.click(page.byId("talk-taps").querySelector("button"));
    page.replies["/api/talk/answers"] = { taps: true, key: null, answers: [] };
    await page.pass(1_500);
    assert.deepEqual([sounds.length, page.text("talk-play"), page.text("talk-answer")], [1, "Stop", words]);
    sounds[0].end();
    assert.equal(page.text("talk-play"), "Stop", "there's more on its way");
    page.replies[talkPath] = answer(2, true);
    await page.pass(1_000);
    assert.equal(sounds.length, 2);
    await page.click("talk-play");
    assert.deepEqual([sounds[1].stopped, page.text("talk-play"), page.text("talk-answer"), page.shown("talk-sheet")], [true, "Play again", words, true]);
    page.replies[talkPath] = answer(3, false);
    await page.pass(1_000);
    assert.equal(sounds.length, 2, "the rest is kept, not played");
    await page.click("talk-play");
    assert.deepEqual([sounds.length, page.text("talk-play")], [5, "Stop"]);
    for (const sound of sounds.slice(2)) sound.end();
    assert.equal(page.text("talk-play"), "Play again");
    await page.click("talk-play");
    assert.equal(page.text("talk-play"), "Stop");
    page.replies["/api/talk/answers"] = () => replied(401, { error: "Unauthorized" });
    await page.pass(3_500);
    assert.deepEqual([page.shown("login-form"), sounds.slice(5).map((one) => one.stopped), page.text("talk-play")], [true, [true, true, true], "Play again"], "he doesn't go on talking on the login page");
  } finally {
    if (held === undefined) Reflect.deleteProperty(globalThis, "AudioContext");
    else Object.defineProperty(globalThis, "AudioContext", held);
  }
});

test("an answer that found a lesson has Open it, which goes to that step in the circuit studio; one with no lesson, or an odd one, has none", async () => {
  const talked = async (/** @type {Record<string, unknown>} */ more) => {
    const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, taps: true, notMe: false }, "/api/talk/answers": { taps: true, key: "ab".repeat(8), answers: ["Yes", "No"] }, "/api/talk/tap": () => replied(202, { id: talkId }), [talkPath]: talkView({ state: "answered", text: "Lesson 3.", ...more }) } });
    await page.pass(3_000);
    await page.click(page.byId("talk-taps").querySelector("button"));
    await page.pass(1_500);
    return page;
  };
  const page = await talked({ opens: { lesson: 3, step: 4 } });
  assert.deepEqual([page.text("talk-answer"), page.shown("talk-open")], ["Lesson 3.", true]);
  await page.click("talk-open");
  assert.deepEqual([page.view.left.map((/** @type {{ to: string }} */ one) => one.to), page.shown("talk-sheet")], [["circuits.html?from=app#lesson/3/4"], false]);
  for (const more of [{}, { opens: null }, { opens: "3/4" }, { opens: { lesson: "3", step: 4 } }, { opens: { lesson: 3 } }]) assert.equal((await talked(more)).shown("talk-open"), false, JSON.stringify(more));
});

test("Jarvis is asking: the sheet he opened closes once he's been answered aloud, but not while an answer tapped on it is on its way, nor if he's said something since", async () => {
  const key = "ab".repeat(8);
  const start = () => openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, taps: true, notMe: false }, "/api/talk/answers": { taps: true, key, answers: ["Yes", "No"] }, "/api/talk/tap": () => replied(202, { id: talkId }), [talkPath]: talkView({}) } });
  const page = await start();
  await page.pass(3_000);
  assert.equal(page.shown("talk-sheet"), true);
  assert.equal(page.text("talk-status"), "Jarvis is asking:");
  page.replies["/api/talk/answers"] = { taps: true, key: null, answers: [] };
  await page.pass(5_000);
  assert.equal(page.shown("talk-sheet"), false);

  const tapped = await start();
  await tapped.pass(3_000);
  await tapped.click(tapped.byId("talk-taps").querySelector("button"));
  tapped.replies["/api/talk/answers"] = { taps: true, key: null, answers: [] };
  await tapped.pass(5_000);
  assert.equal(tapped.shown("talk-sheet"), true);
});

test("Jarvis is asking: what he asked shows over the answers to tap, also under an old answer that's still up, and goes with them", async () => {
  const asking = (/** @type {string} */ key, /** @type {object} */ more = {}) => ({ taps: true, key, answers: ["I'm up", "5 more minutes"], ...more });
  const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, taps: true, notMe: true }, "/api/talk/answers": asking("ab".repeat(8), { question: "It's 06:45. Are you up?" }), "/api/talk/tap": () => replied(202, { id: talkId }), "/api/talk/not-me": () => replied(202, { id: talkId }), [talkPath]: talkView({ state: "answered", text: "Marked." }) } });
  await page.pass(3_000);
  assert.deepEqual([page.text("talk-status"), page.shown("talk-asked"), page.text("talk-asked")], ["Jarvis is asking:", true, "It's 06:45. Are you up?"]);
  await page.click(page.byId("talk-taps").querySelector("button"));
  assert.equal(page.shown("talk-asked"), false, "answered, so it isn't still being asked");
  await page.pass(3_000);
  assert.equal(page.text("talk-answer"), "Marked.");
  page.replies["/api/talk/answers"] = asking("cd".repeat(8), { question: "Reminder: take the parcel back." });
  await page.pass(3_000);
  assert.deepEqual([page.text("talk-answer"), page.shown("talk-asked"), page.text("talk-asked")], ["Marked.", true, "Reminder: take the parcel back."]);
  page.replies["/api/talk/answers"] = { taps: true, key: null, answers: [] };
  await page.pass(3_000);
  assert.deepEqual([page.shown("talk-asked"), page.shown("talk-taps")], [false, false]);
  page.replies["/api/talk/answers"] = asking("ef".repeat(8), { question: "Marked." });
  await page.pass(3_000);
  assert.deepEqual([page.shown("talk-taps"), page.shown("talk-asked")], [true, false], "his answer above already ends with it");
  await page.click("talk-not-me");
  assert.deepEqual([page.shown("talk-answer"), page.text("talk-asked")], [false, "Marked."], "that answer's gone, so the question's back over what he can tap");
  await page.pass(3_000);
  assert.deepEqual([page.text("talk-answer"), page.shown("talk-asked"), page.shown("talk-taps")], ["Marked.", false, true], "and isn't said twice once an answer ending in it comes");
  const order = ["talk-answer", "talk-asked", "talk-taps"].map((id) => page.byId("talk-sheet").children.indexOf(page.byId(id)));
  assert.ok(order[0] >= 0 && order[0] < order[1] && order[1] < order[2], "over the answers, not under them");
  assert.equal(page.byId("talk-asked").getAttribute("aria-live"), "polite");
  const older = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, taps: true }, "/api/talk/answers": asking("ab".repeat(8)) } });
  await older.pass(3_000);
  assert.deepEqual([older.shown("talk-taps"), older.shown("talk-asked")], [true, false], "a Jarvis from before this sends no question");
});

test("a login that runs out brings the login box back, with why, and stops every timer until he's in again", async () => {
  const page = await openPage({ features: { ...featuresOf("most") }, replies: { ...pageReplies(), "/api/talk/status": { jarvis: true, taps: true, notMe: false } } });
  await page.click("open-note");
  page.byId("note-text").value = "half a note";
  const good = { ...page.replies };
  for (const path of Object.keys(good)) page.replies[path] = () => replied(401, { error: "Unauthorized" });
  await page.pass(31_000);
  assert.equal(page.shown("login-form"), true);
  assert.equal(page.shown("dashboard"), false);
  assert.equal(page.text("message"), loginGoneText);
  assert.equal(page.byId("note-dialog").open, false, "a dialog left open would block the login box");
  page.forget();
  await page.pass(120_000);
  assert.deepEqual(page.asks, [], "a wrong token a minute is what the hub's lockout counts");
  Object.assign(page.replies, good, { "/api/auth/login": { ok: true } });
  page.byId("token").value = "made-up";
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.shown("dashboard"), true);
  assert.equal(page.byId("note-text").value, "half a note", "what he was writing is still there");
  page.forget();
  await page.pass(30_000);
  const looks = page.asked("/api/talk/answers");
  assert.ok(looks > 5 && looks <= 31_000 / 1_500 + 1, `one loop asks what he can tap, not two: ${looks}`);
});

test("a note he was writing as his login ran out opens again once he's back in, saying it wasn't sent", async () => {
  const page = await openPage({ features: { ...featuresOf("most"), memoryUpload: true }, replies: { ...pageReplies(), "/api/auth/login": { ok: true } } });
  const runOut = async () => {
    const good = page.replies["/api/bins"];
    page.replies["/api/bins"] = () => replied(401, { error: "Unauthorized" });
    await page.pass(31_000);
    assert.equal(page.shown("login-form"), true);
    page.replies["/api/bins"] = good;
    page.byId("login-form").requestSubmit();
    await page.settle();
    assert.equal(page.shown("dashboard"), true);
  };
  await page.click("open-note");
  page.byId("note-text").value = "half a note";
  await runOut();
  assert.deepEqual([page.byId("note-dialog").open, page.byId("note-text").value, page.text("note-status")], [true, "half a note", "Your login ran out before this was sent. Your note is still here."]);
  page.byId("note-dialog").close();
  await page.pass(5);
  page.replies["/api/auth/logout"] = { ok: true };
  await page.click("logout");
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.byId("note-dialog").open, false, "it's opened once, not at every login after");
  await runOut();
  assert.equal(page.byId("note-dialog").open, false, "one he'd shut himself stays shut");
  await page.click("open-note");
  page.byId("note-form").reset();
  page.byId("note-text").value = "";
  page.byId("note-title").value = "";
  await runOut();
  assert.equal(page.byId("note-dialog").open, false, "an empty one has nothing to come back to");
  await page.click("open-note");
  page.byId("note-text").value = "half a note";
  page.replies["/api/system/features"] = { ...featuresOf("most"), memoryInbox: false, memoryUpload: false };
  await runOut();
  assert.equal(page.byId("note-dialog").open, false, "with notes switched off since, there's nowhere for it to go");
});

test("an answer he was waiting for as his login ran out still comes once he's back in, and logging out himself leaves nothing of it on the page", async () => {
  const page = await talkingPage({ "/api/auth/login": { ok: true }, "/api/auth/logout": { ok: true } });
  await page.pass(700);
  page.replies["/api/talk/status"] = () => replied(401, { error: "Unauthorized" });
  await page.hide(false);
  assert.equal(page.shown("login-form"), true);
  await page.pass(8 * 60_000, 10_000);
  page.replies["/api/talk/status"] = { jarvis: true, taps: false, notMe: true };
  const runOut = async () => {
    const good = page.replies["/api/talk/status"];
    page.replies["/api/talk/status"] = () => replied(401, { error: "Unauthorized" });
    await page.hide(false);
    page.replies["/api/talk/status"] = good;
    page.byId("login-form").requestSubmit();
    await page.settle();
    page.forget();
  };
  page.byId("login-form").requestSubmit();
  await page.pass(1_500);
  assert.equal(page.text("talk-status"), "Waiting for Jarvis to pick it up...", "his seven minutes to answer start again, however long he was logged out");
  page.replies[talkPath] = offline;
  await page.pass(3_500);
  await runOut();
  await page.pass(1_000);
  assert.deepEqual([page.asked(talkPath), page.text("talk-status")], [1, "Waiting for Jarvis to pick it up..."], "nor does one missed look count with the ones from before");
  page.replies[talkPath] = talkView({ state: "answered", heard: "what's on today", text: "Dentist at 3." });
  await page.pass(10_000);
  assert.deepEqual([page.shown("talk-sheet"), page.text("talk-answer"), page.text("talk-status")], [true, "Dentist at 3.", ""]);
  await runOut();
  await page.pass(3_000);
  assert.equal(page.asked(talkPath), 0, "one that's been answered isn't asked for again");
  await page.click("talk-not-me");
  await page.click("logout");
  assert.equal(page.shown("login-form"), true);
  page.byId("login-form").requestSubmit();
  await page.settle();
  page.forget();
  await page.pass(3_000);
  assert.deepEqual([page.shown("talk-sheet"), page.byId("talk-answer").hidden, page.asked(talkPath)], [false, true, 0]);
});

test("a login that runs out while he's holding the talk button lets the microphone go and says so, and what he was thinking out loud isn't asked for until he's back in", async () => {
  const stops = { tracks: 0 };
  const wired = { connect: () => {}, disconnect: () => {} };
  class Sound {
    sampleRate = 16_000;
    destination = {};
    audioWorklet = { addModule: async () => {} };
    resume = async () => {};
    createMediaStreamSource = () => wired;
    createGain = () => ({ gain: {}, ...wired });
  }
  class Worklet {
    port = { onmessage: null, postMessage: () => {} };
    connect() {}
    disconnect() {}
  }
  const thought = { id: talkId, startedAt: "2026-12-14T08:00:00.000Z", until: "2026-12-14T09:00:00.000Z", seconds: 60, live: false, next: 2, waiting: 0, pieces: [], version: 1, sorted: { question: null, headlines: "Paint the shed blue" } };
  const page = await openPage({ features: { talk: true }, around: { AudioContext: Sound, AudioWorkletNode: Worklet }, replies: { "/api/talk/status": { jarvis: true, thinks: true, thinking: true }, "/api/talk/think": { thinks: true, canSend: true, shut: null, held: true, thought, sorting: false }, "/api/auth/login": { ok: true } } });
  Object.assign(globalThis.navigator, { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => (stops.tracks += 1), addEventListener: () => {} }] }) } });
  assert.equal(page.text("think-words"), "Paint the shed blue");
  page.byId("talk").dispatchEvent(pageEvent("keydown", { key: "Enter" }));
  await page.settle();
  assert.equal(page.text("talk-status"), "Listening: let go to send.");
  const good = page.replies["/api/talk/status"];
  page.replies["/api/talk/status"] = () => replied(401, { error: "Unauthorized" });
  await page.hide(false);
  assert.deepEqual([page.shown("login-form"), stops.tracks, page.text("talk-status")], [true, 1, "Your login ran out, so that wasn't sent. Hold the button and say it again."]);
  page.forget();
  await page.pass(2 * 60_000, 5_000);
  assert.equal(page.asked("/api/talk/think"), 0);
  page.replies["/api/talk/status"] = good;
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.asked("/api/talk/think"), 1);
});

test("Log in tapped twice sends one login, not two, and a wrong token twice counts once", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await openPage({ features: {}, replies: { "/api/health": () => replied(401, {}), "/api/auth/login": () => new Promise((done) => void waiting.push(done)) } });
  page.byId("login-form").requestSubmit();
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.asked("/api/auth/login", "POST"), 1);
  waiting[0](replied(401, {}));
  await page.settle();
  assert.equal(page.text("message"), "Wrong token.");
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.asked("/api/auth/login", "POST"), 2, "and he can try again");
});

test("Log in says it's trying, and a hub that never answers gives the button back in seconds", async () => {
  const page = await openPage({ features: {}, replies: { "/api/health": () => replied(401, {}), "/api/auth/login": silent } });
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("message"), "Logging in...");
  await page.pass(16_000);
  assert.equal(page.text("message"), "Couldn't reach the hub. Try again.");
  page.replies["/api/auth/login"] = { ok: true };
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("message"), page.shown("login-form")], ["Logged in.", false]);
});

test("logging this phone out from the list of logins leaves nothing of Jarvis's answer, as Log out does, and logging out another one leaves it up", async () => {
  const { sessions } = pageReplies()["/api/auth/sessions"];
  for (const current of [true, false]) {
    const page = await openPage({ features: { talk: true, loginSessions: true }, replies: { ...pageReplies(), "/api/talk/status": { jarvis: true, taps: false, notMe: true }, "/api/talk/not-me": () => replied(202, { id: talkId }), [talkPath]: talkView({ state: "answered", heard: "what's on today", text: "Dentist at 3." }), "/api/auth/login": { ok: true } } });
    page.byId("talk-sheet").hidden = false;
    await page.click("talk-not-me");
    await page.pass(1_000);
    assert.equal(page.text("talk-answer"), "Dentist at 3.");
    await page.open("security");
    const row = sessions.findIndex((/** @type {any} */ one) => one.current === current);
    page.replies[`DELETE /api/auth/sessions/${sessions[row].id}`] = { done: true };
    await page.click(page.byId("devices-list").children[row].querySelector("button"));
    await page.settle();
    assert.equal(page.shown("login-form"), current);
    if (current) page.byId("login-form").requestSubmit();
    await page.pass(1_000);
    assert.deepEqual([page.shown("talk-sheet"), page.byId("talk-answer").hidden], [!current, current]);
  }
});

test("logging back in straight away leaves one loop asking what he can tap, whether the last ask was waiting its turn or on its way", async () => {
  for (const waiting of [0, 2_500]) {
    const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, taps: true, notMe: false }, "/api/talk/answers": { taps: true, key: null, answers: [] }, "/api/auth/login": { ok: true } } });
    /** @type {((reply: unknown) => void) | null} */
    let late = null;
    if (waiting > 0) page.replies["/api/talk/answers"] = () => new Promise((done) => void (late = done));
    await page.pass(waiting);
    page.replies["/api/talk/status"] = () => replied(401, { error: "Unauthorized" });
    await page.hide(false);
    assert.equal(page.shown("login-form"), true);
    page.replies["/api/talk/status"] = { jarvis: true, taps: true, notMe: false };
    page.replies["/api/talk/answers"] = { taps: true, key: null, answers: [] };
    page.byId("login-form").requestSubmit();
    await page.settle();
    /** @type {((reply: unknown) => void) | null} */ (late)?.({ taps: true, key: null, answers: [] });
    await page.settle();
    page.forget();
    await page.pass(15_000, 250);
    assert.ok(page.asked("/api/talk/answers") <= 11, `${page.asked("/api/talk/answers")} asks in 15 seconds`);
  }
});

test("a features list that failed isn't asked for again once the login has gone", async () => {
  const gone = await openPage({ features: /** @type {any} */ (() => replied(401, { error: "Unauthorized" })) });
  assert.equal(gone.shown("login-form"), true);
  gone.forget();
  await gone.pass(60_000);
  assert.deepEqual(gone.asks, []);
  const later = await openPage({ features: offline, replies: { "/api/auth/logout": { ok: true } } });
  await later.click("logout");
  later.forget();
  await later.pass(60_000);
  assert.deepEqual(later.asks, []);
});

test("only the hub's own routes say a login has gone: the login itself and the first health check say their own things", () => {
  for (const path of ["/api/bins", "/api/wand/state", "/api/talk/answers?x=1", "/api/system/features"]) assert.equal(saysLoginGone(path), true, path);
  for (const path of ["/api/auth/login", "/api/auth/logout", "/api/auth/sessions", "/api/health", "/talk-worklet.js", "https://www.example.com/api/bins"]) assert.equal(saysLoginGone(path), false, path);
});

test("a refused mode change keeps its reason on a line of its own, and the next change clears it", async () => {
  const page = await openPage({ features: { modes: true }, replies: { "GET /api/mode": pageReplies()["/api/mode"], "POST /api/mode": () => replied(409, { error: "the hub is locked down" }) } });
  const gaming = () => page.byId("mode-buttons").children.find((/** @type {any} */ one) => one.textContent === "Gaming");
  await page.click("mode-pill");
  await page.click(gaming());
  assert.equal(page.shown("mode-refused"), true);
  assert.equal(page.text("mode-refused"), "Couldn't switch the mode: the hub is locked down.");
  assert.match(page.text("mode-now"), /^Normal since/);
  page.replies["POST /api/mode"] = { ...pageReplies()["/api/mode"], mode: "gaming" };
  await page.click(gaming());
  assert.deepEqual([page.byId("mode-sheet").open, page.byId("mode-refused").hidden, page.text("mode-pill")], [false, true, "Gaming"]);
  assert.match(page.text("mode-now"), /^Gaming since/);
});

test("a wrong undo PIN leaves Undo up to try again, whichever way the undo failed", async () => {
  const locked = { ...fixture("lockdown-card", "open"), locked: true, since: "2026-12-14T08:00:00.000Z", by: "phone" };
  const page = await openPage({ replies: { "GET /api/lockdown": locked, "/api/lockdown/undo/ask": { challenge: "ab".repeat(16) }, "/api/lockdown/undo": () => replied(403, { error: "that isn't the PIN" }) } });
  await page.open("security");
  const tryOnce = async () => {
    await page.click("lockdown-undo");
    assert.equal(page.shown("lockdown-undo"), false);
    page.byId("lockdown-pin").value = "111111";
    await page.click("lockdown-yes");
  };
  await tryOnce();
  assert.equal(page.text("lockdown-text"), "Couldn't undo it: that isn't the PIN.");
  assert.equal(page.shown("lockdown-undo"), true);
  page.replies["/api/lockdown/undo"] = offline;
  await tryOnce();
  assert.equal(page.shown("lockdown-undo"), true);
  page.replies["/api/lockdown/undo/ask"] = () => replied(429, { error: "wait a minute" });
  await tryOnce();
  assert.equal(page.shown("lockdown-undo"), true);
});

test("Worth it? reads the 12 normal prices the hub keeps for a search", () => {
  const reply = fixture("deals-worth", "reply");
  const step = reply.rows[0].history[0];
  const withSteps = (/** @type {number} */ count) => ({ ...reply, rows: [{ ...reply.rows[0], history: Array.from({ length: count }, () => step) }] });
  assert.equal(isDealPageReply(withSteps(12)), true);
  assert.equal(isDealPageReply(withSteps(13)), false);
});

test("a features list that fails as the page opens is asked for again, and the cards come when it answers", async () => {
  for (const failing of [offline, () => replied(500, { error: "starting" })]) {
    const page = await openPage({ features: /** @type {any} */ (failing), replies: pageReplies() });
    const tile = () => page.page.querySelector('[data-page="bins"]') !== null;
    assert.equal(tile(), false);
    assert.match(page.text("switches"), /Trying again\.$/);
    await page.pass(featuresRetryMs[0] + 100);
    page.replies["/api/system/features"] = { bins: true };
    await page.pass(featuresRetryMs[1] + 100);
    assert.equal(tile(), true);
    page.forget();
    await page.pass(120_000);
    assert.equal(page.asked("/api/system/features"), 0, "once it has answered it isn't asked again");
  }
  assert.deepEqual([0, 1, 2, 3, 50].map(featuresRetry), [3_000, 10_000, 30_000, 30_000, 30_000]);
});

test("pausing the music leaves its bar up with Play on it, which plays it again, and the bar goes only when Spotify has nothing on", async () => {
  const on = { playing: true, item: { name: "A song title", by: ["An artist"] }, device: { name: "the desk speaker" } };
  const page = await openPage({ features: { spotify: true }, replies: { "/api/spotify/playing": on, "POST /api/spotify/pause": { ok: true }, "POST /api/spotify/play": { ok: true } } });
  const bar = () => [page.shown("now-playing"), page.byId("now-playing").classList.contains("paused"), page.byId("playing-pause").getAttribute("aria-label")];
  const pressed = () => page.asks.filter((one) => one.method === "POST").map((one) => one.path);
  assert.deepEqual(bar(), [true, false, "Pause"]);
  await page.click("playing-pause");
  await page.pass(1_000);
  assert.deepEqual(bar(), [true, false, "Pause"], "Spotify can take a moment to say so");
  page.replies["/api/spotify/playing"] = { ...on, playing: false };
  await page.pass(2_500);
  assert.deepEqual(bar(), [true, true, "Play"]);
  assert.equal(page.text("playing-title"), "A song title - An artist");
  await page.click("playing-pause");
  assert.deepEqual(pressed(), ["/api/spotify/pause", "/api/spotify/play"]);
  page.replies["/api/spotify/playing"] = on;
  await page.pass(3_500);
  assert.deepEqual(bar(), [true, false, "Pause"]);
  page.replies["/api/spotify/playing"] = { playing: false, item: null, device: null };
  await page.pass(31_000);
  assert.equal(page.shown("now-playing"), false);
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(style, /\n  \.now-playing\.paused \.level rect \{\n    animation: none;/, "the bars don't dance to a song that's stopped");
  assert.match(style, /\n\.now-playing\.paused \.level rect \{\n  transform-origin: center;\n  transform: scaleY\(0\.25\);\n\}/, "they lie flat");
  assert.match(style, /\n\.now-playing:not\(\.paused\) \.when-paused,\n\.now-playing\.paused \.when-playing \{\n  display: none;\n\}/, "one picture at a time, the one that fits what it does");
  assert.deepEqual(page.byId("playing-pause").children.map((/** @type {any} */ one) => [one.getAttribute("class"), one.children.length]), [["when-playing", 2], ["when-paused", 1]]);
});

test("music that's been paused for two hours lets go of its bar, however often the app's opened, and the bar's back when it plays or is paused somewhere new", async () => {
  /** @type {Map<string, string>} */
  const kept = new Map();
  const localStorage = { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, value), removeItem: (/** @type {string} */ key) => void kept.delete(key) };
  const paused = { playing: false, progressMs: 83_412, item: { name: "A song title", by: ["An artist"] }, device: null };
  const open = async (/** @type {unknown} */ reply) => {
    const page = await openPage({ features: { spotify: true }, replies: { "/api/spotify/playing": reply } });
    Object.assign(page.view, { localStorage });
    return page;
  };
  const first = await open({ ...paused, playing: true });
  first.replies["/api/spotify/playing"] = paused;
  await first.pass(31_000);
  assert.equal(first.shown("now-playing"), true);
  assert.match(kept.get("music-paused") ?? "", /^\d{13} 83412$/, "when and how far in, and never the song");
  const twoHours = 2 * 60 * 60_000;
  kept.set("music-paused", `${Date.now() - twoHours + 45_000} 83412`);
  await first.pass(30_000);
  assert.equal(first.shown("now-playing"), true, "a little under two hours");
  await first.pass(30_000);
  assert.deepEqual([first.shown("now-playing"), first.text("spotify-now")], [false, "Paused: A song title - An artist"], "Listen still says what it was");
  const again = await open(paused);
  kept.set("music-paused", `${Date.now() - twoHours} 83412`);
  await again.pass(31_000);
  assert.equal(again.shown("now-playing"), false, "opening the app again doesn't start it over");
  again.replies["/api/spotify/playing"] = { ...paused, progressMs: 90_000 };
  await again.pass(30_000);
  assert.equal(again.shown("now-playing"), true, "paused somewhere else is a new pause");
  kept.set("music-paused", `${Date.now() - twoHours} 90000`);
  again.replies["/api/spotify/playing"] = { ...paused, playing: true, progressMs: 91_000 };
  await again.pass(30_000);
  assert.deepEqual([again.shown("now-playing"), kept.size], [true, 0]);
});

test("Find my phone stops saying it's ringing when the ring's over, and why it couldn't doesn't stay on Home for good", async () => {
  const page = await openPage({ features: { findPhone: true }, replies: { "POST /api/phone/find": { sent: true, seconds: 30 } } });
  await page.click("find-phone");
  assert.equal(page.text("home-status"), "Ringing the phone. Tap the phone button again to stop it.");
  await page.pass(31_000);
  assert.deepEqual([page.text("home-status"), page.byId("find-phone").getAttribute("aria-label")], ["It's stopped ringing.", "Find my phone"]);
  await page.pass(2 * 60_000, 10_000);
  assert.equal(page.text("home-status"), "");
  page.replies["POST /api/phone/find"] = offline;
  await page.click("find-phone");
  assert.equal(page.text("home-status"), "Couldn't reach the API.");
  await page.pass(2 * 60_000 + 1_000, 10_000);
  assert.equal(page.text("home-status"), "", "the hub's been back for a while by then");
});

test("what Home says about the phone is there two minutes from the last time it's said, never wipes something newer, and goes whatever it was", async () => {
  const page = await openPage({ features: { findPhone: true }, replies: { "POST /api/phone/find": offline } });
  const says = () => page.text("home-status");
  await page.click("find-phone");
  await page.pass(110_000, 10_000);
  await page.click("find-phone");
  await page.pass(20_000, 10_000);
  assert.equal(says(), "Couldn't reach the API.", "said again, it doesn't go with the first one's two minutes");
  page.replies["POST /api/phone/find"] = { sent: true, seconds: 60 };
  await page.pass(80_000, 10_000);
  await page.click("find-phone");
  await page.pass(30_000, 10_000);
  assert.equal(says(), "Ringing the phone. Tap the phone button again to stop it.", "an older line's time doesn't take a newer one away");
  page.replies["POST /api/phone/found"] = () => replied(500, { error: "Pretend trouble" });
  await page.click("find-phone");
  await page.pass(31_000);
  assert.equal(says(), "Couldn't stop it: Pretend trouble.", "the ring's end isn't said over why it couldn't be stopped");
  const goes = async (/** @type {string} */ words) => {
    assert.equal(says(), words);
    await page.pass(2 * 60_000 + 1_000, 10_000);
    assert.equal(says(), "", words);
  };
  await goes("Couldn't stop it: Pretend trouble.");
  page.replies["POST /api/phone/find"] = { sent: true };
  await page.click("find-phone");
  await goes("Sent to the phone.");
  Object.assign(page.replies, { "POST /api/phone/find": { sent: true, seconds: 60 }, "POST /api/phone/found": {} });
  await page.click("find-phone");
  await page.click("find-phone");
  await goes("Stopped ringing.");
});

test("a mode whose answer was lost on the way back is looked up before the page says whether it changed", async () => {
  const mode = (/** @type {string} */ now) => ({ .../** @type {Record<string, unknown>} */ (pageReplies()["/api/mode"]), mode: now });
  const page = await openPage({ features: { modes: true }, replies: { "/api/mode": mode("normal") } });
  const pick = async (/** @type {() => void} */ hub) => {
    page.replies["POST /api/mode"] = () => (hub(), offline);
    if (!page.byId("mode-sheet").open) await page.click("mode-pill");
    await page.click(page.byId("mode-buttons").children[3]);
    return [page.byId("mode-sheet").open, page.text("mode-pill"), page.byId("mode-refused").hidden ? "" : page.text("mode-refused")];
  };
  assert.deepEqual(await pick(() => {}), [true, "Normal", "Couldn't reach the API, so the mode didn't change."]);
  assert.deepEqual(await pick(() => void (page.replies["/api/mode"] = offline)), [true, "Mode", "Couldn't reach the API, so the mode may not have changed."]);
  page.replies["/api/mode"] = mode("normal");
  await page.pass(11_000);
  assert.deepEqual(await pick(() => void (page.replies["/api/mode"] = mode("gaming"))), [false, "Gaming", ""], "the hub had changed it");
  /** @type {(reply: unknown) => void} */
  let answer = () => {};
  Object.assign(page.replies, { "POST /api/mode": () => new Promise((done) => (answer = done)), "/api/mode": mode("coding") });
  await page.click("mode-pill");
  await page.click(page.byId("mode-buttons").children[4]);
  await page.pass(11_000);
  assert.equal(page.text("mode-pill"), "Coding");
  page.replies["/api/mode"] = offline;
  answer(offline);
  await page.settle();
  assert.equal(page.byId("mode-sheet").open, false, "the page had already seen it change, so there's nothing to say it may not have");
});

test("a mode that switched but couldn't be saved keeps the sheet open and says so", async () => {
  const page = await openPage({ features: { modes: true }, replies: { "GET /api/mode": pageReplies()["/api/mode"], "POST /api/mode": { ...pageReplies()["/api/mode"], mode: "gaming", saved: false } } });
  await page.click("mode-pill");
  await page.click(page.byId("mode-buttons").children.find((/** @type {any} */ one) => one.textContent === "Gaming"));
  assert.deepEqual([page.byId("mode-sheet").open, page.shown("mode-refused"), page.text("mode-pill")], [true, true, "Gaming"]);
  assert.equal(page.text("mode-refused"), "It's switched, but the hub couldn't save it, so a restart would forget it.");
});

test("Remove tapped twice on something shared is said as removed, never that it couldn't be, and a log out whose answer was lost doesn't say you're still logged in", async () => {
  let gone = false;
  const shared = { id: "0123abcd", title: "A clip", text: null, link: null, print: false, at: "2026-12-14T07:05:00.000Z" };
  const page = await openPage({ features: { ...featuresOf("all"), shared: true }, replies: { ...pageReplies(), "/api/shared": () => ({ most: 100, items: gone ? [] : [shared] }), "DELETE /api/shared/0123abcd": () => {
    const reply = gone ? replied(404, { error: "No shared thing has that id" }) : { removed: true };
    gone = true;
    return reply;
  } } });
  await page.open("jarvis/inbox");
  const remove = page.byId("shared-card").querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Remove");
  remove.click();
  remove.click();
  await page.settle();
  assert.deepEqual([page.asked("/api/shared/0123abcd", "DELETE"), page.text("shared-status")], [2, "Removed."]);
  page.replies["/api/auth/logout"] = offline;
  await page.click("logout");
  assert.equal(page.text("logout-status"), "Couldn't reach the API, so you may still be logged in. Try again.");
});

test("the server's memory and disk are read again every five seconds while its page is up, alone, and not while the phone's away, on another page or logged out", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/auth/logout": { ok: true } } });
  const others = ["/api/system/doctor", "/api/system/alerts", "/api/system/backup", "/api/system/wifi-reconnects"];
  await page.open("health");
  assert.equal(page.shown("status-card"), true);
  page.forget();
  await page.pass(30_000);
  assert.equal(page.asked("/api/system/status"), 6, "six times in thirty seconds");
  assert.deepEqual(others.map((path) => page.asked(path)), [0, 0, 0, 0], "and nothing else on the page with it");
  await page.hide(true);
  page.forget();
  await page.pass(30_000);
  assert.equal(page.asked("/api/system/status"), 0, "not while it's hidden");
  await page.hide(false);
  page.forget();
  await page.pass(10_000);
  assert.equal(page.asked("/api/system/status"), 2, "and again once it's back");
  await page.open("media/downloads");
  page.forget();
  await page.pass(30_000);
  assert.equal(page.asked("/api/system/status"), 0, "not from another page");
  await page.open("health");
  await page.pass(10_000);
  await page.click("logout");
  assert.equal(page.shown("login-view"), true);
  page.forget();
  await page.pass(30_000);
  assert.equal(page.asked("/api/system/status"), 0, "not once he's logged out");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /\n {2}clearInterval\(refreshTimer\);\n {2}clearInterval\(vitalsTimer\);\n/, "its timer stops where the downloads' one does");
  assert.match(app, /\nconst vitalsEveryMs = 5_000;\n/);
  assert.match(app, /\nconst vitalsLeastMs = 4_000;\n/);
  assert.match(app, /\n {2}"status-card": \{ every: vitalsLeastMs, least: vitalsLeastMs, load: \(\) => loadServer\(\) \},\n/);
  assert.ok(app.includes("vitalsTimer = setInterval(refreshVitals, vitalsEveryMs);"));
});

test("the downloads are read again every two seconds while they're the view that's up, and no card but them and the server's memory and disk is let under five", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("media/downloads");
  assert.equal(page.shown("downloads-card"), true);
  page.forget();
  await page.pass(20_000);
  assert.equal(page.asked("/api/media/downloads"), 10, "ten times in twenty seconds");
  await page.hide(true);
  page.forget();
  await page.pass(20_000);
  assert.equal(page.asked("/api/media/downloads"), 0, "not while it's hidden");
  await page.hide(false);
  await page.open("health");
  page.forget();
  await page.pass(20_000);
  assert.equal(page.asked("/api/media/downloads"), 0, "not from another page");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /\nconst leastEveryMs = 5_000;\n/);
  assert.match(app, /\nconst downloadsEveryMs = 2_000;\n/);
  assert.match(app, /\nconst downloadsLeastMs = 1_600;\n/);
  assert.match(app, /\n {2}"downloads-card": \{ every: 0, least: downloadsLeastMs, load: \(\) => loadDownloads\(\) \},\n/);
  assert.deepEqual([...app.matchAll(/\bleast: (\w+)/g)].map((found) => found[1]), ["downloadsLeastMs", "vitalsLeastMs"], "only the downloads and the server's memory and disk have a floor of their own");
  assert.ok(app.includes("Date.now() - last < Math.max(one.every, one.least ?? leastEveryMs)"));
  assert.ok(app.includes("refreshTimer = setInterval(refreshDownloads, downloadsEveryMs);"));
});

test("a timer that ticks a little late each time, with answers that take a while, still reads the server's memory and disk and the downloads on every tick", async () => {
  const late = [30, 180, 60, 240, 20, 120];
  const lateTimers = {
    setInterval: (/** @type {() => void} */ run, /** @type {number} */ ms) => {
      const timer = { next: /** @type {any} */ (undefined), turn: 0, from: Date.now() };
      const wait = () => {
        timer.turn += 1;
        timer.next = setTimeout(() => (run(), wait()), timer.from + timer.turn * ms + late[timer.turn % late.length] - Date.now());
      };
      wait();
      return timer;
    },
    clearInterval: (/** @type {any} */ timer) => clearTimeout(timer?.next),
  };
  const kept = pageReplies();
  const slow = (/** @type {string} */ path, /** @type {number} */ ms) => () => new Promise((done) => setTimeout(() => done(kept[path]), ms));
  const page = await openPage({ features: featuresOf("all"), replies: { ...kept, "/api/system/status": slow("/api/system/status", 350), "/api/media/downloads": slow("/api/media/downloads", 90) }, around: lateTimers });
  await page.open("health");
  await page.pass(7_500, 50);
  page.forget();
  await page.pass(60_000, 50);
  assert.equal(page.asked("/api/system/status"), 12, "twelve ticks in a minute, twelve reads");
  await page.open("media/downloads");
  await page.pass(1_000, 50);
  page.forget();
  await page.pass(40_000, 50);
  assert.equal(page.asked("/api/media/downloads"), 20, "twenty ticks in forty seconds, twenty reads");
});
