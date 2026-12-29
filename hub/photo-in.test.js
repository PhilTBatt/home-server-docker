// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { drawnOn, goesWords, jpegOf, mostPhotoBytes, mostTyped, offWords, plainAsk } from "./photo-in.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const key = "ab".repeat(16);
const talkId = "00000000000000a1";
const answered = { id: talkId, state: "answered", heard: "what is this", text: "A resistor.", question: null, asks: 0, voiceComing: false, voice: false, voices: 0 };

/**
 * @param {number[]} [sizes]
 */
function fakeCanvas(sizes = [1000]) {
  /** @type {unknown[][]} */
  const drawn = [];
  /** @type {number[]} */
  const qualities = [];
  return {
    drawn,
    qualities,
    width: 1,
    height: 1,
    getContext: () => ({ fillStyle: "", fillRect: (/** @type {unknown[]} */ ...at) => void drawn.push(["fill", ...at]), drawImage: (/** @type {unknown} */ _picture, /** @type {unknown[]} */ ...at) => void drawn.push(["draw", ...at]) }),
    toBlob: (/** @type {(blob: Blob) => void} */ done, /** @type {string} */ type, /** @type {number} */ quality) => {
      qualities.push(Math.round(quality * 100) / 100);
      done(new Blob([new Uint8Array(sizes[Math.min(qualities.length, sizes.length) - 1])], { type }));
    },
  };
}

test("a photo is drawn again at 1600 pixels at most and sent as a JPEG under 2 MB, so nothing the phone wrote in the file goes with it", async () => {
  const canvas = fakeCanvas([mostPhotoBytes + 1, mostPhotoBytes]);
  assert.equal(drawnOn(/** @type {any} */ ({ width: 4000, height: 3000 }), /** @type {any} */ (canvas), 1600), true);
  assert.deepEqual([canvas.width, canvas.height, canvas.drawn.at(-1)], [1600, 1200, ["draw", 0, 0, 1600, 1200]]);
  const photo = await jpegOf(/** @type {any} */ (canvas));
  assert.deepEqual([photo?.type, photo?.size, canvas.qualities], ["image/jpeg", mostPhotoBytes, [0.85, 0.65]], "made smaller until it fits");
  assert.equal(await jpegOf(/** @type {any} */ (fakeCanvas([mostPhotoBytes + 1]))), null, "and never sent when it can't be");
  assert.equal(drawnOn(/** @type {any} */ ({ width: 0, height: 0 }), /** @type {any} */ (fakeCanvas()), 1600), false);
});

/**
 * @param {Record<string, any>} [replies]
 * @param {Record<string, unknown>} [status]
 */
async function photoPage(replies = {}, status = { jarvis: true, photos: true }) {
  const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": status, "POST /api/talk/photo": () => replied(201, { key, seconds: 120 }), "POST /api/talk/typed": () => replied(202, { id: talkId }), "POST /api/talk": () => replied(202, { id: talkId }), [`/api/talk/${talkId}`]: answered, ...replies } });
  const canvas = fakeCanvas();
  Object.assign(page.byId("photo-in-picture"), { getContext: canvas.getContext, toBlob: canvas.toBlob });
  let closed = 0;
  Object.defineProperty(globalThis, "createImageBitmap", { configurable: true, writable: true, value: async (/** @type {any} */ file) => (file.bad === true ? Promise.reject(new Error("not a picture")) : { width: 800, height: 600, close: () => void (closed += 1) }) });
  /** @type {{ headers: Record<string, string>, path: string }[]} */
  const sent = [];
  const before = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => {
    if (init?.method === "POST") sent.push({ path, headers: init.headers ?? {} });
    return before(path, init);
  });
  Object.assign(page.view, { fetch: globalThis.fetch });
  const pick = async (/** @type {any} */ file = {}, from = "photo-in-pick") => {
    page.byId(from).files = [file];
    page.byId(from).dispatchEvent(pageEvent("change"));
    await page.settle();
  };
  return { ...page, pick, sent, closed: () => closed };
}

test("the two buttons are there only while the hub says a photo can be asked about, and a picked one shows small, with where it goes and a way to take it off", async () => {
  const sheet = html.slice(html.indexOf('<section id="talk-sheet"'), html.indexOf('<section id="now-playing"'));
  assert.match(sheet, /<div id="talk-photo" class="talk-choices" role="group" aria-label="Ask about a photo" hidden>/);
  const without = await photoPage({}, { jarvis: true });
  assert.equal(without.byId("talk-photo").hidden, true);
  const page = await photoPage();
  assert.deepEqual([page.byId("talk-photo").hidden, page.shown("photo-in")], [false, false]);
  page.byId("talk-sheet").hidden = false;
  await page.pick();
  assert.deepEqual([page.shown("photo-in"), page.byId("talk-photo").hidden, page.text("photo-in-note"), page.closed()], [true, true, goesWords, 1]);
  assert.match(goesWords, /goes to Claude/);
  assert.equal(page.asks.some((one) => one.method === "POST"), false, "nothing leaves the phone until he asks");
  await page.click("photo-in-remove");
  assert.deepEqual([page.shown("photo-in"), page.byId("talk-photo").hidden, page.byId("photo-in-picture").width], [false, false, 1], "and taking it off wipes it");
  await page.pick({ bad: true });
  assert.deepEqual([page.shown("photo-in"), page.text("talk-status")], [false, "That picture couldn't be opened here. Try another."]);
});

test("Take a photo asks for the camera and Pick one doesn't, since a phone may show only its gallery without being asked, and a photo from either is used the same way", async () => {
  const input = (/** @type {string} */ id) => new RegExp(`<input id="${id}"[^>]*>`).exec(html)?.[0] ?? "";
  assert.match(input("photo-in-take"), /type="file" accept="image\/\*" capture="environment"[^>]* hidden>/);
  assert.match(input("photo-in-pick"), /type="file" accept="image\/\*"[^>]* hidden>/);
  assert.doesNotMatch(input("photo-in-pick"), /capture/);
  const page = await photoPage();
  page.byId("talk-sheet").hidden = false;
  /** @type {string[]} */
  const opened = [];
  for (const id of ["photo-in-take", "photo-in-pick"]) page.byId(id).addEventListener("click", () => void opened.push(id));
  assert.deepEqual([page.text("talk-photo-take"), page.text("talk-photo-pick")], ["Take a photo", "Pick one"]);
  await page.click("talk-photo-take");
  await page.click("talk-photo-pick");
  assert.deepEqual(opened, ["photo-in-take", "photo-in-pick"]);
  for (const from of ["photo-in-take", "photo-in-pick"]) {
    await page.pick({}, from);
    assert.deepEqual([page.shown("photo-in"), page.shown("talk-photo"), page.byId(from).value], [true, false, ""], from);
    await page.click("photo-in-remove");
    assert.deepEqual([page.shown("photo-in"), page.shown("talk-photo")], [false, true]);
  }
});

test("a typed question sends the photo, then the question with its key, and the photo's gone from the page", async () => {
  const page = await photoPage();
  page.byId("talk-sheet").hidden = false;
  await page.pick();
  page.byId("photo-in-text").value = "  what  is this bit? ";
  page.byId("photo-in-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  const posts = page.asks.filter((one) => one.method === "POST");
  assert.deepEqual(posts.map((one) => one.path), ["/api/talk/photo", "/api/talk/typed"]);
  assert.equal(/** @type {Blob} */ (posts[0].body).type, "image/jpeg");
  assert.deepEqual([posts[1].body, page.sent[1].headers["talk-photo"]], [{ text: "what is this bit?" }, key]);
  assert.equal(page.shown("photo-in"), false);
  await page.pass(1000);
  assert.equal(page.text("talk-answer"), "A resistor.");
  await page.pick();
  page.byId("photo-in-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual(page.asks.filter((one) => one.path === "/api/talk/typed").at(-1)?.body, { text: plainAsk }, "nothing typed asks what it is");
  assert.equal(Number(page.byId("photo-in-text").maxLength), mostTyped);
});

test("a photo or question that couldn't be sent says why and stays there to try again", async () => {
  const page = await photoPage({ "POST /api/talk/photo": () => replied(429, { error: "today's are used up" }) });
  page.byId("talk-sheet").hidden = false;
  await page.pick();
  const ask = async () => {
    page.byId("photo-in-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await ask();
  assert.deepEqual([page.text("talk-status"), page.shown("photo-in"), page.asked("/api/talk/typed", "POST")], ["Couldn't send the photo: today's are used up.", true, 0]);
  page.replies["POST /api/talk/photo"] = offline;
  await ask();
  assert.deepEqual([page.text("talk-status"), page.shown("photo-in"), page.asked("/api/talk/typed", "POST")], ["Couldn't reach the API, so Jarvis wasn't asked. The photo's still here: ask again.", true, 0]);
  page.replies["POST /api/talk/photo"] = () => replied(201, { key });
  page.replies["POST /api/talk/typed"] = () => replied(409, { error: "That photo has gone" });
  await ask();
  assert.deepEqual([page.text("talk-status"), page.shown("photo-in"), page.byId("photo-in-ask").disabled], ["Couldn't send it: That photo has gone.", true, false]);
});

test("guest mode or the switch going off takes a photo that's waiting off the page, and so does closing the sheet", async () => {
  const page = await photoPage();
  page.byId("talk-sheet").hidden = false;
  await page.pick();
  await page.click("talk-close");
  page.byId("talk-sheet").hidden = false;
  assert.equal(page.shown("photo-in"), false);
  await page.pick();
  page.byId("photo-in-text").value = "which way round?";
  page.replies["/api/talk/status"] = { jarvis: false };
  await page.pass(31_000);
  assert.deepEqual([page.shown("photo-in"), page.byId("photo-in-text").value], [true, "which way round?"], "Jarvis being started again takes nothing of his");
  page.replies["/api/talk/status"] = { jarvis: true };
  await page.pass(31_000);
  assert.deepEqual([page.shown("photo-in"), page.byId("talk-photo").hidden, page.byId("photo-in-picture").width], [false, true, 1]);
  assert.equal(page.text("talk-status"), offWords, "and never without a word");
  page.replies["/api/talk/status"] = { jarvis: true, photos: true };
  await page.pass(31_000);
  assert.equal(page.shown("talk-photo"), true);
  page.replies["/api/talk/status"] = { jarvis: false };
  await page.pass(31_000);
  assert.equal(page.shown("talk-photo"), false, "with no photo waiting there's none to lose, and no one to show one to");
});

test("a spoken question carries the photo's key too, and a recording with no photo carries none", async () => {
  const page = await photoPage();
  let clock = 1000;
  mock.method(performance, "now", () => clock);
  /** @type {any} */
  let node = null;
  class Sound {
    sampleRate = 16_000;
    destination = {};
    audioWorklet = { addModule: async () => {} };
    resume = async () => {};
    createMediaStreamSource = () => ({ connect: () => {}, disconnect: () => {} });
    createGain = () => ({ gain: {}, connect: () => {}, disconnect: () => {} });
  }
  class Worklet {
    port = { onmessage: /** @type {any} */ (null), postMessage: () => {} };
    constructor() {
      node = this;
    }
    connect() {}
    disconnect() {}
  }
  for (const [name, value] of Object.entries({ AudioContext: Sound, AudioWorkletNode: Worklet })) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  Object.assign(globalThis.navigator, { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {}, addEventListener: () => {} }] }) } });
  const ask = async () => {
    page.byId("talk").dispatchEvent(pageEvent("keydown", { key: "Enter" }));
    await page.settle();
    node.port.onmessage({ data: new Float32Array(16_000).fill(0.1) });
    clock += 1000;
    page.byId("talk").dispatchEvent(pageEvent("keyup", { key: "Enter" }));
    await page.settle();
  };
  await ask();
  assert.deepEqual(page.sent.map((one) => [one.path, one.headers["talk-photo"]]), [["/api/talk", undefined]]);
  await page.pick();
  page.sent.length = 0;
  await ask();
  assert.deepEqual(page.sent.map((one) => [one.path, one.headers["talk-photo"]]), [["/api/talk/photo", undefined], ["/api/talk", key]]);
  assert.equal(page.shown("photo-in"), false);
  await page.pick();
  page.sent.length = 0;
  page.replies["POST /api/talk/photo"] = () => replied(409, { error: "The hub's in guest mode" });
  await ask();
  assert.deepEqual([page.sent.map((one) => one.path), page.text("talk-status")], [["/api/talk/photo"], "Couldn't send the photo: The hub's in guest mode."], "and the question isn't asked without its photo");
  mock.restoreAll();
});
