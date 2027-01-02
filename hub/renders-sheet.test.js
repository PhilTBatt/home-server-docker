// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { aboutWords, failedWords, isRenderJob, isRendersReply, makingWords, noPicturesWords, notLoadedWords, notRunningWords, rendersPollMs, saveName, sureWords, tookWords, unreachedWords, unreadWords } from "./renders-sheet.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const source = readFileSync(new URL("./renders-sheet.js", import.meta.url), "utf8");
const good = /** @type {any} */ (pageReplies()["/api/renders"]);
const [film, still] = good.renders;
const other = { ...still, id: "00000be9", model: "000000ab", title: "my hook" };
const none = { ...good, renders: [] };
const job = { id: "00000c01", model: "000000aa", title: "Cable clip v3", kind: "turn", by: "phone", started: "2026-12-18T09:00:00.000Z", done: 12, of: 72 };
const failed = { model: "000000aa", title: "Cable clip v3", kind: "still", says: "The picture took too long, so it was stopped.", at: "2026-12-18T09:00:00.000Z" };
const hostile = '<img src=x onerror="alert(1)">';

/** @param {Record<string, unknown>} replies @param {number} [which] */
async function sheet(replies, which = 0) {
  const page = await openPage({ features: { models: true }, replies: { ...pageReplies(), ...replies } });
  await page.open("workshop/models");
  await page.click(page.byId("modellib-rows").querySelectorAll("li")[which].querySelector("button"));
  const asked = () => page.asks.filter((one) => one.path === "/api/renders" && one.method === "GET").length;
  const sent = () => page.asks.filter((one) => one.method !== "GET" && (one.path.startsWith("/api/renders") || one.path.startsWith("/api/bench"))).map((one) => [one.method, one.path, one.body]);
  return Object.assign(page, { asked, sent });
}

test("the hub's reply is taken only as it should be", () => {
  for (const fine of [good, none, { ...none, job, failed }, { ...none, running: false }, { guest: true, running: false, job: null, failed: null, renders: [] }]) assert.ok(isRendersReply(fine));
  for (const bad of [null, [], {}, { ...good, guest: 0 }, { ...good, running: "yes" }, { ...good, guest: true }, { ...none, guest: true }, { ...good, job: undefined }, { ...good, job: {} }, { ...good, failed: undefined }, { ...good, failed: { ...failed, says: "" } }, { ...good, failed: { ...failed, at: "now" } }, { ...good, renders: {} }, { ...good, renders: [film, film] }, { ...good, renders: Array.from({ length: 61 }, (_, index) => ({ ...film, id: String(index).padStart(8, "0") })) }]) assert.equal(isRendersReply(bad), false, JSON.stringify(bad)?.slice(0, 120));
  for (const bad of [{ id: "../../x" }, { model: "000000AA" }, { title: " " }, { title: "x".repeat(121) }, { kind: "film" }, { made: "yesterday" }, { made: "2026-99-18T09:00:00.000Z" }, { seconds: -1 }, { seconds: "9" }, { bytes: NaN }]) assert.equal(isRendersReply({ ...good, renders: [{ ...film, ...bad }] }), false, JSON.stringify(bad));
  assert.ok(isRenderJob(job));
  for (const bad of [{ id: 1 }, { by: "guest" }, { started: "" }, { done: -1 }, { done: 73 }, { done: 1.5 }, { of: 0 }, { kind: "both" }]) assert.equal(isRenderJob({ ...job, ...bad }), false, JSON.stringify(bad));
});

test("what it says about a job, a picture and a failure reads plainly, and a failure goes once a newer one worked", () => {
  const made = /** @type {any} */ (job);
  assert.equal(makingWords(made, "000000aa"), "Making the film: frame 12 of 72.");
  assert.equal(makingWords({ ...made, done: 0 }, "000000aa"), "Starting the film. It can take up to half an hour.");
  assert.equal(makingWords({ ...made, kind: "still", done: 0, of: 1 }, "000000ab"), "Making the picture of Cable clip v3. It takes a few minutes.");
  assert.deepEqual([tookWords(0.2), tookWords(59.4), tookWords(59.6), tookWords(540)], ["took 1 s", "took 59 s", "took 1 min", "took 9 min"]);
  assert.equal(aboutWords({ ...film, made: "2026-07-01T12:05:00.000Z" }), "Film · 1 Jul, 13:05 · took 9 min");
  assert.deepEqual([saveName("Cable clip v3", "still"), saveName("../évil\n<b>", "turn"), saveName("鉤", "still")], ["Cable clip v3.jpg", "evil b.mp4", "model.jpg"]);
  const was = { ...none, failed };
  assert.deepEqual([failedWords(was, "000000aa"), failedWords(was, "000000ab"), failedWords({ ...was, job: made }, "000000aa")], [failed.says, "", ""]);
  assert.equal(failedWords({ ...was, renders: [{ ...still, made: "2026-12-18T09:01:00.000Z" }] }, "000000aa"), "");
  assert.equal(failedWords({ ...was, renders: [{ ...still, made: "2026-12-18T08:59:00.000Z" }] }, "000000aa"), failed.says);
});

test("a model with nothing made yet has both buttons and one line saying what they make, and nothing is asked for again", async () => {
  const page = await sheet({ "/api/renders": { ...none, renders: [other] } });
  assert.deepEqual([page.shown("renders-box"), page.text("renders-still"), page.text("renders-turn"), page.text("renders-note")], [true, "Blender picture", "Blender film", noPicturesWords]);
  assert.deepEqual([page.byId("renders-still").disabled, page.byId("renders-turn").disabled, page.shown("renders-kept"), page.shown("renders-making")], [false, false, false, false], "another model's picture isn't shown here");
  await page.pass(rendersPollMs * 4);
  assert.equal(page.asked(), 1, "it's only asked again while something's being made");
});

test("the newest made of this model is shown, a film in its own player, and a small one below swaps it", async () => {
  const page = await sheet({ "/api/renders": { ...good, renders: [film, other, still] } });
  assert.deepEqual([page.shown("renders-film"), page.byId("renders-film").getAttribute("src"), page.shown("renders-picture"), page.shown("renders-note")], [true, `/api/renders/${film.id}/file`, false, false]);
  assert.match(html, /<video id="renders-film" class="renders-shown" controls loop muted playsinline preload="auto" hidden><\/video>/);
  assert.match(page.text("renders-about"), /^Film · .+ · took 9 min$/);
  assert.deepEqual([page.byId("renders-save").getAttribute("href"), page.byId("renders-save").getAttribute("download")], [`/api/renders/${film.id}/file`, "Cable clip v3.mp4"]);
  const thumbs = () => page.byId("renders-strip").querySelectorAll("button");
  assert.deepEqual(thumbs().map((/** @type {any} */ one) => [one.getAttribute("aria-pressed"), one.children[0].tagName]), [["true", "SPAN"], ["false", "IMG"]]);
  assert.deepEqual([thumbs()[0].textContent, page.byId("renders-strip").querySelectorAll("video").length], ["Film", 0], "the strip fetches no film");
  const before = thumbs();
  await page.click(before[1]);
  assert.ok(thumbs().every((/** @type {any} */ one, /** @type {number} */ at) => one === before[at]), "a tap makes no new ones");
  assert.deepEqual(thumbs().map((/** @type {any} */ one) => one.getAttribute("aria-pressed")), ["false", "true"]);
  assert.deepEqual([page.shown("renders-film"), page.byId("renders-film").getAttribute("src"), page.byId("renders-picture").getAttribute("src"), page.byId("renders-save").getAttribute("download")], [false, null, `/api/renders/${still.id}/file`, "Cable clip v3.jpg"], "the film stops when it's swapped");
  assert.equal(page.byId("renders-picture").alt, "A Blender picture of Cable clip v3");
  page.byId("renders-picture").dispatchEvent(pageEvent("error"));
  assert.equal(page.text("renders-line"), notLoadedWords.still);
  const one = await sheet({ "/api/renders": { ...good, renders: [still] } });
  assert.deepEqual([one.shown("renders-strip"), one.shown("renders-picture")], [false, true], "one on its own has no strip");
});

test("asking for a film shows its frames, asks every three seconds until it's made, then shows it", async () => {
  let reply = /** @type {any} */ (none);
  const page = await sheet({ "/api/renders": () => replied(200, reply), "POST /api/renders": (/** @type {any} */ ask) => {
    reply = { ...none, job: { ...job, done: 0 } };
    return replied(202, { job: { ...job, kind: ask.body.kind, done: 0 } });
  } });
  await page.click("renders-turn");
  assert.deepEqual(page.sent(), [["POST", "/api/renders", { kind: "turn", model: "000000aa" }]]);
  assert.deepEqual([page.shown("renders-start"), page.text("renders-making-words"), page.shown("renders-bar"), page.shown("renders-stop")], [false, "Starting the film. It can take up to half an hour.", false, true]);
  reply = { ...none, job };
  const before = page.asked();
  await page.pass(rendersPollMs);
  assert.equal(page.asked(), before + 1);
  assert.deepEqual([page.text("renders-making-words"), page.shown("renders-bar"), page.byId("renders-bar").getAttribute("value"), page.byId("renders-bar").getAttribute("max")], ["Making the film: frame 12 of 72.", true, "12", "72"]);
  reply = { ...none, renders: [film] };
  await page.pass(rendersPollMs);
  assert.deepEqual([page.shown("renders-making"), page.shown("renders-start"), page.shown("renders-film"), page.text("renders-line")], [false, true, true, "The film's ready."]);
  const done = page.asked();
  await page.pass(rendersPollMs * 3);
  assert.equal(page.asked(), done);
});

test("it stops asking when the sheet's shut, and an answer that lands after is dropped", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await sheet({ "/api/renders": () => (waiting.length === 0 ? new Promise((done) => waiting.push(done)) : { ...none, job }) });
  page.byId("modellib-sheet").close();
  await page.settle();
  waiting[0](replied(200, { ...good, job }));
  await page.settle();
  await page.pass(rendersPollMs * 3);
  assert.deepEqual([page.asked(), page.byId("renders-box").hidden, page.byId("renders-film").getAttribute("src"), page.byId("renders-strip").children.length], [1, true, null, 0]);
});

test("a job for another model says whose it is and can be stopped from here", async () => {
  let reply = { ...none, job: { ...job, model: "000000ab", title: hostile } };
  const page = await sheet({ "/api/renders": () => replied(200, reply), "DELETE /api/renders/job": () => {
    reply = none;
    return replied(200, { stopped: true });
  } });
  assert.equal(page.text("renders-making-words"), `Making the film of ${hostile}: frame 12 of 72.`);
  assert.equal(page.byId("renders-making-words").children.length, 0, "a title is only ever words");
  await page.click("renders-stop");
  assert.deepEqual([page.sent(), page.text("renders-line"), page.shown("renders-start")], [[["DELETE", "/api/renders/job", null]], "Stopped.", true]);
});

test("a refusal is said in the hub's words, and a double tap asks once", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await sheet({ "/api/renders": none, "POST /api/renders": () => new Promise((done) => waiting.push(done)) });
  await page.click("renders-still");
  assert.equal(page.byId("renders-turn").disabled, true);
  page.byId("renders-turn").dispatchEvent(pageEvent("click"));
  await page.settle();
  assert.equal(page.sent().length, 1);
  waiting[0](replied(503, { error: "The server's short of memory just now." }));
  await page.settle();
  assert.deepEqual([page.text("renders-line"), page.byId("renders-still").disabled, page.shown("renders-making")], ["Couldn't start it: The server's short of memory just now.", false, false]);
  const odd = await sheet({ "/api/renders": none, "POST /api/renders": () => replied(202, { job: { ...job, done: 90 } }) });
  await odd.click("renders-still");
  assert.deepEqual([odd.text("renders-line"), odd.shown("renders-making")], [unreadWords, false]);
});

test("one that failed says why, and with the picture maker off the buttons are too but what's made is still there", async () => {
  const wrong = await sheet({ "/api/renders": { ...none, failed } });
  assert.deepEqual([wrong.text("renders-note"), wrong.byId("renders-note").classList.contains("is-wrong"), wrong.byId("renders-still").disabled], [failed.says, true, false]);
  const off = await sheet({ "/api/renders": { ...good, running: false } });
  assert.deepEqual([off.text("renders-note"), off.byId("renders-still").disabled, off.byId("renders-turn").disabled, off.shown("renders-film")], [notRunningWords, true, true, true]);
  const both = await sheet({ "/api/renders": { ...none, running: false, failed } });
  assert.equal(both.text("renders-note"), `${failed.says} ${notRunningWords}`);
});

test("a hub that can't be reached or read when the sheet opens says so, with no buttons to press", async () => {
  for (const [reply, words] of /** @type {[any, string][]} */ ([[offline, unreachedWords], [{ ...good, renders: [{ ...film, id: "x" }] }, unreadWords], [() => replied(500, { error: "The list of pictures is damaged." }), "Couldn't read what's been made: The list of pictures is damaged."]])) {
    const page = await sheet({ "/api/renders": reply });
    assert.deepEqual([page.text("renders-line"), ...["renders-start", "renders-making", "renders-note", "renders-kept"].map((id) => page.shown(id))], [words, false, false, false, false]);
  }
});

test("guests, the lockdown and a hub from before it show none of it", async () => {
  for (const reply of [{ guest: true, running: false, job: null, failed: null, renders: [] }, () => replied(423, { error: "Locked down" }), () => replied(409, { error: "Guests are here" }), () => replied(404, { error: "no" })]) {
    const page = await sheet({ "/api/renders": reply });
    assert.deepEqual([page.shown("renders-box"), page.byId("renders-film").getAttribute("src"), page.byId("renders-picture").getAttribute("src")], [false, null, null]);
  }
  let reply = /** @type {any} */ ({ ...good, job });
  const page = await sheet({ "/api/renders": () => reply });
  assert.equal(page.shown("renders-film"), true);
  reply = replied(423, { error: "Locked down" });
  await page.pass(rendersPollMs);
  assert.deepEqual([page.shown("renders-box"), page.byId("renders-film").getAttribute("src"), page.byId("renders-strip").children.length], [false, null, 0], "a lockdown part way through takes them off");
});

test("a hub that can't be reached while one's being made says so, keeps asking, and takes the words back", async () => {
  let reply = /** @type {any} */ ({ ...none, job });
  const page = await sheet({ "/api/renders": () => reply });
  reply = offline;
  await page.pass(rendersPollMs);
  assert.deepEqual([page.text("renders-line"), page.shown("renders-making")], [unreachedWords, true]);
  reply = { ...none, job: { ...job, done: 30 } };
  await page.pass(rendersPollMs);
  assert.deepEqual([page.text("renders-line"), page.text("renders-making-words")], ["", "Making the film: frame 30 of 72."]);
});

test("deleting takes two taps on the same one, and choosing another starts again", async () => {
  let reply = good;
  const page = await sheet({ "/api/renders": () => replied(200, reply), [`DELETE /api/renders/${still.id}`]: () => {
    reply = { ...good, renders: [film] };
    return replied(200, { deleted: true });
  } });
  await page.click("renders-delete");
  assert.equal(page.text("renders-delete"), sureWords);
  await page.click(page.byId("renders-strip").querySelectorAll("button")[1]);
  assert.deepEqual([page.text("renders-delete"), page.sent()], ["Delete", []]);
  await page.click("renders-delete");
  await page.pass(600);
  await page.click("renders-delete");
  assert.deepEqual([page.sent(), page.text("renders-line"), page.text("renders-delete"), page.shown("renders-film"), page.shown("renders-strip")], [[["DELETE", `/api/renders/${still.id}`, null]], "Deleted.", "Delete", true, false]);
});

test("On the wall puts up the one that's showing and says what the wall did", async () => {
  const page = await sheet({ "POST /api/bench/show": { wall: "opened", say: "It's on the wall." } });
  page.byId("modellib-turn").hidden = false;
  await page.click("renders-wall");
  assert.deepEqual([page.sent(), page.text("renders-line"), page.shown("modellib-turn")], [[["POST", "/api/bench/show", { what: "picture", id: film.id }]], "It's on the wall.", false], "there's nothing to turn on a picture");
  const off = await sheet({ "POST /api/bench/show": { wall: "off", say: "The wall's off, so it's there when it's next on." } });
  await off.click("renders-wall");
  assert.equal(off.text("renders-line"), "The wall's off, so it's there when it's next on.");
  const busy = await sheet({ "POST /api/bench/show": () => replied(409, { error: "A walk-through is open." }) });
  await busy.click("renders-wall");
  assert.equal(busy.text("renders-line"), "Couldn't put it on the wall: A walk-through is open.");
});

test("words from a model go in as text only", () => {
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML/);
});

test("a failure is read out, and the frame count that changes every few seconds isn't", () => {
  assert.match(html, /<p id="renders-note" class="small" aria-live="polite" hidden><\/p>/);
  assert.match(html, /<p id="renders-making-words"><\/p>/);
  assert.match(html, /<p id="renders-line" class="small" aria-live="polite"><\/p>/);
});
