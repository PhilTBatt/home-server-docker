// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { offline, openPage, replied } from "./page-rig.js";

const html = readFileSync(new URL("./settings.html", import.meta.url), "utf8");
const butler = { id: "Abcd1234Efgh", name: "The Butler", about: "Dry and calm", made: true };
const other = { id: "Wxyz9876Mnop", name: "<b>Second</b> try", about: null, made: false };
const known = (/** @type {Record<string, unknown>} */ more = {}) => ({ jarvis: true, token: true, looking: false, state: "known", ageMs: 1000, engine: "elevenlabs", voices: [other, butler], pick: { id: butler.id, name: butler.name, steady: 50 }, trouble: null, code: null, usage: { month: "2026-12", characters: 12_300, most: 140_000, costEstimateUsd: 0.492 }, words: [{ word: "Cholmondeley", said: "chumley" }], ...more });
const row = (/** @type {string} */ id, /** @type {string} */ name) => ({ id, name, value: "Kept by Jarvis", set: true, where: "Here.", link: null });
const general = { groups: [{ id: "sound", name: "Sound", about: "How loud Jarvis is", rows: [row("voice", "Jarvis's voice: volume")] }, { id: "day", name: "Your day", about: "The days", rows: [row("office-days", "office days")] }] };
const clip = "0123456789abcdef";

/** @param {Record<string, unknown>} [replies] */
async function opened(replies = {}, hash = "") {
  const rig = await openPage({ html, script: "settings.js", hash, replies: { "/api/settings/general": general, "/api/voice": known(), ...replies } });
  const card = () => rig.page.querySelector("#voice-card");
  rig.page.querySelectorAll("#settings-groups .page-tile").find((one) => one.textContent.startsWith("His voice"))?.click();
  const buttons = (/** @type {string} */ text) => (card()?.querySelectorAll("button") ?? []).filter((one) => one.textContent === text);
  const rows = () => (card()?.querySelectorAll("#voice-list li") ?? []).map((one) => one.textContent);
  const type = (/** @type {string} */ id, /** @type {string} */ text) => {
    rig.byId(id).value = text;
    rig.byId(id).dispatchEvent({ type: "input", bubbles: true });
  };
  return { ...rig, card, buttons, rows, type };
}

test("the card is straight after Sound, with the month's use, his designed voice first, In use where the button would be, and names only ever as text", async () => {
  const { page, card, rows, text, buttons } = await opened();
  assert.deepEqual(page.querySelectorAll("#settings-groups .page-tile-name").map((one) => one.textContent), ["Sound", "His voice", "Your day"]);
  assert.equal(text("voice-used"), "12,300 of 140,000 characters this month, about $0.49");
  assert.deepEqual(rows(), ["The ButlerDry and calmPlayIn use", "<b>Second</b> tryPlayUse this one"]);
  assert.equal(card()?.querySelectorAll("#voice-list b").length, 0);
  assert.deepEqual([buttons("Play").length, buttons("Use this one").length, buttons("Hear it").length, buttons("Remove").length, buttons("Add").length], [2, 1, 2, 1, 1]);
  assert.equal(buttons("Use this one")[0].getAttribute("aria-label"), "Use this one: <b>Second</b> try");
  assert.match(card()?.querySelector("#voice-word-list")?.textContent ?? "", /^Cholmondeley, said chumley/);
});

test("his tile says which voice he has, and any trouble, without being opened", async () => {
  const tile = async (/** @type {unknown} */ reply) => {
    const { page } = await opened({ "/api/voice": reply });
    const one = page.querySelectorAll(".page-tile").find((each) => each.textContent.startsWith("His voice"));
    return [one?.querySelector(".page-tile-line")?.textContent, one?.classList.contains("is-marked")];
  };
  assert.deepEqual(await tile(known()), ["The Butler", false]);
  assert.deepEqual(await tile(known({ trouble: "key" })), ["Using his spare voice", true]);
  assert.deepEqual(await tile(known({ token: false })), ["Needs his own key", true]);
  assert.deepEqual(await tile(known({ jarvis: false })), ["Jarvis isn't running", true]);
  assert.deepEqual(await tile(known({ engine: "kokoro" })), ["Who he sounds like", false]);
  const later = await opened({ "/api/voice": known() });
  later.byId("voice-word").focus();
  later.replies["/api/voice"] = known({ trouble: "limit" });
  /** @type {any} */ (globalThis).document.dispatchEvent({ type: "visibilitychange" });
  await later.settle();
  assert.match(later.page.querySelectorAll(".page-tile")[1].textContent, /Using his spare voice/);
  assert.equal(later.page.activeElement?.id, "voice-word", "the tile changing doesn't take him out of the box he's typing in");
});

test("the card isn't there with an older hub, in guest mode, with an answer it can't read or with the hub away, and the rest of the page still is", async () => {
  for (const reply of [replied(404, { error: "Route GET:/voice not found" }), replied(409, { error: "guest" }), { state: "known" }, offline]) {
    const { page, card, text } = await opened({ "/api/voice": reply });
    assert.equal(card() === null, true);
    assert.equal(page.querySelectorAll("#settings-groups .page-tile").length, 2);
    assert.equal(text("settings-message"), "");
  }
});

test("the search keeps the card for voice, counts it, and takes it away for anything else, also when the page opens on another setting", async () => {
  const { card, type, text } = await opened();
  type("settings-query", "voice");
  assert.deepEqual([card() !== null, text("settings-found")], [true, "2 settings found."]);
  type("settings-query", "steadiness");
  assert.deepEqual([card() !== null, text("settings-found")], [true, "1 setting found."]);
  type("settings-query", "office");
  assert.equal(card() === null, true);
  type("settings-query", "");
  assert.equal(card() === null, false);
  const { card: away } = await opened({}, "#find=office-days");
  assert.equal(away() === null, true);
});

test("Play asks with the slider's place, says Getting it, holds every other button until the sound's there, then plays the hub's own clip", async () => {
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  const { buttons, byId, asks, settle, type, page } = await opened({ "POST /api/voice/play": () => new Promise((resolve) => (answer = resolve)) });
  /** @type {string[]} */
  const played = [];
  const sound = byId("voice-sound");
  sound.play = async () => void played.push(sound.getAttribute("src"));
  sound.pause = () => void played.push("stopped");
  type("voice-steady", "80");
  buttons("Play")[1].click();
  await settle();
  assert.deepEqual(asks.at(-1), { method: "POST", path: "/api/voice/play", body: { voice: other.id, steady: 80 } });
  assert.equal(page.querySelectorAll("#voice-list .voice-said")[1].textContent, "Getting it...");
  assert.equal(page.querySelectorAll("#voice-list .voice-said")[0].textContent, "");
  assert.ok(page.querySelectorAll("#voice-card button").every((one) => one.disabled), "one at a time");
  assert.equal(byId("voice-steady").disabled, true);
  answer({ clip });
  await settle();
  assert.deepEqual(played, ["stopped", `/api/voice/clip/${clip}`]);
  assert.equal(page.querySelectorAll("#voice-list .voice-said")[1].textContent, "");
  assert.ok(page.querySelectorAll("#voice-card button").every((one) => !one.disabled));
});

test("a failure is said beside the button that was pressed, and the buttons come back", async () => {
  for (const [reply, words] of /** @type {[unknown, string][]} */ ([[replied(409, { error: "ElevenLabs didn't answer. Try again in a minute" }), "ElevenLabs didn't answer. Try again in a minute."], [offline, "Couldn't reach the hub. Check you're on the home Wi-Fi or Tailscale, then try again."], [{ clip: "https://example.com/a.wav" }, "The hub's answer wasn't a sound. Try again."]])) {
    const { buttons, page, settle } = await opened({ "POST /api/voice/play": reply });
    buttons("Play")[0].click();
    await settle();
    assert.deepEqual(page.querySelectorAll("#voice-list .voice-said").map((one) => one.textContent), [words, ""]);
    assert.ok(page.querySelectorAll("#voice-card button").every((one) => !one.disabled));
  }
  const { buttons, page, settle, byId } = await opened({ "POST /api/voice/play": { clip } });
  byId("voice-sound").play = async () => Promise.reject(new Error("NotAllowedError"));
  buttons("Play")[0].click();
  await settle();
  assert.match(page.querySelectorAll("#voice-list .voice-said")[0].textContent, /^The phone wouldn't play it/);
});

test("Use this one keeps the voice and the slider's place, and moving the slider brings the button back for the voice in use", async () => {
  const { buttons, rows, asks, settle, type } = await opened({ "POST /api/voice/use": (/** @type {{ body: any }} */ ask) => known({ pick: { id: ask.body.voice, name: "x", steady: ask.body.steady } }) });
  type("voice-steady", "80");
  assert.deepEqual(rows().map((one) => /In use$/.test(one)), [false, false]);
  assert.match(rows()[0], /In use now, with the slider somewhere else/);
  assert.equal(buttons("Use this one").length, 2);
  buttons("Use this one")[1].click();
  await settle();
  assert.deepEqual(asks.at(-1), { method: "POST", path: "/api/voice/use", body: { voice: other.id, steady: 80 } });
  assert.deepEqual(rows(), ["The ButlerDry and calmPlayUse this one", "<b>Second</b> tryPlayIn use"]);
});

test("a word is heard before it's added, added once both boxes are filled, and taken out", async () => {
  const more = known({ words: [{ word: "Cholmondeley", said: "chumley" }, { word: "Belvoir", said: "beaver" }] });
  const { buttons, byId, asks, settle, type, text, page } = await opened({ "POST /api/voice/words/play": { clip }, "POST /api/voice/words": more, "POST /api/voice/words/remove": known({ words: [] }) });
  buttons("Add")[0].click();
  await settle();
  assert.equal(text("voice-word-said"), "Type the word, and how it sounds.");
  const before = asks.length;
  type("voice-word", "Belvoir");
  byId("voice-word-hear").click();
  await settle();
  type("voice-word-sounds", "beaver");
  byId("voice-word-hear").click();
  await settle();
  buttons("Add")[0].click();
  await settle();
  assert.deepEqual(asks.slice(before).map((one) => [one.path, one.body]), [["/api/voice/words/play", { word: "Belvoir" }], ["/api/voice/words/play", { said: "beaver" }], ["/api/voice/words", { word: "Belvoir", said: "beaver" }]]);
  assert.deepEqual([text("voice-word-said"), byId("voice-word").value, byId("voice-word-sounds").value], ["Added. He says Belvoir that way from now on.", "", ""]);
  assert.deepEqual(page.querySelectorAll("#voice-word-list .settings-name").map((one) => one.textContent), ["Cholmondeley, said chumley", "Belvoir, said beaver"]);
  buttons("Remove")[1].click();
  await settle();
  assert.deepEqual(asks.at(-1), { method: "POST", path: "/api/voice/words/remove", body: { word: "Belvoir" } });
  assert.equal(page.querySelectorAll("#voice-word-list li").length, 0);
});

test("with Kokoro there's a line and the words but no voices, with Jarvis stopped only the line, and trouble or an empty account says what to do", async () => {
  const kokoro = await opened({ "/api/voice": known({ engine: "kokoro", voices: null, pick: null, usage: null }) });
  assert.match(kokoro.text("voice-line"), /^He's speaking with Kokoro/);
  assert.deepEqual([kokoro.shown("voice-online"), kokoro.shown("voice-words"), kokoro.shown("voice-line")], [false, true, true]);
  const stopped = await opened({ "/api/voice": known({ jarvis: false }) });
  assert.equal(stopped.text("voice-line"), "Start Jarvis to change his voice.");
  assert.deepEqual([stopped.shown("voice-online"), stopped.shown("voice-words")], [false, false]);
  const unkeyed = await opened({ "/api/voice": { jarvis: false, token: false, looking: false, state: "never" } });
  assert.match(unkeyed.text("voice-line"), /^Jarvis needs his own key to the hub first/);
  const empty = await opened({ "/api/voice": known({ voices: [], pick: null, trouble: "key" }) });
  assert.match(empty.text("voice-none"), /^No voices in the account yet/);
  assert.match(empty.text("voice-trouble"), /^ElevenLabs turned his key down/);
  const turned = await opened({ "/api/voice": known({ trouble: "away", code: "unsupported_model" }) });
  assert.match(turned.text("voice-trouble"), /^ElevenLabs is turning him down .* Their word for it: unsupported_model\.$/);
  assert.deepEqual([empty.shown("voice-steadiness"), empty.shown("voice-trouble"), empty.shown("voice-line")], [false, true, false]);
  const fine = await opened();
  assert.deepEqual([fine.shown("voice-trouble"), fine.shown("voice-none"), fine.shown("voice-steadiness")], [false, false, true]);
});

const third = { id: "Made1234Made", name: "Third try", about: null, made: true };

test("coming back to the page looks again, says so quietly while Jarvis fetches the list, and puts new voices in with the old rows left exactly where they were", async () => {
  /** @type {unknown[]} */
  const replies = [known({ looking: true }), known({ looking: true }), known({ voices: [third, other, butler] })];
  const { page, rows, text, asked, pass, hide, card, settle } = await opened({ "/api/voice": () => replies.shift() ?? known({ voices: [third, other, butler] }) });
  await settle();
  assert.equal(text("voice-looking"), "Looking for new voices...");
  const before = page.querySelectorAll("#voice-list li");
  const typing = /** @type {any} */ (card()?.querySelector("#voice-word"));
  typing.focus();
  typing.value = "Belv";
  await pass(1000);
  assert.deepEqual([rows().length, text("voice-looking")], [2, "Looking for new voices..."]);
  await pass(1000);
  const after = page.querySelectorAll("#voice-list li");
  assert.deepEqual(rows().map((one) => one.replace(/Play.*$/, "")), ["The ButlerDry and calm", "<b>Second</b> try", "Third try"]);
  assert.ok(before[0] === after[0] && before[1] === after[1], "the same rows, not new ones");
  assert.ok(page.activeElement === typing);
  assert.deepEqual([typing.value, text("voice-looking"), asked("/api/voice")], ["Belv", "1 new voice, at the end of the list.", 3]);
  await pass(30_000);
  assert.equal(asked("/api/voice"), 3, "it stops asking once the list's in");
  await hide(true);
  assert.equal(asked("/api/voice"), 3);
  await hide(false);
  assert.equal(asked("/api/voice"), 4, "flicking back asks again with no reload");
});

test("nothing's drawn while a finger is down, and what was last touched stays where it is on the screen when the list changes above it", async () => {
  /** @type {unknown[]} */
  const replies = [known({ looking: true })];
  const { page, rows, pass, card, view, settle } = await opened({ "/api/voice": () => replies.shift() ?? known({ voices: [third, other, butler] }) });
  Object.assign(view, { innerHeight: 844 });
  await settle();
  const box = /** @type {any} */ (card()?.querySelector("#voice-word"));
  box.getBoundingClientRect = () => ({ top: 300 + rows().length * 100 });
  box.dispatchEvent({ type: "pointerdown", bubbles: true });
  await pass(3000);
  assert.equal(rows().length, 2, "a finger's down, so it waits");
  view.scrollTo(0, 50);
  page.dispatchEvent({ type: "pointerup" });
  await pass(1000);
  assert.deepEqual([rows().length, view.scrollY], [3, 150]);
});

test("a play going on isn't disturbed by the new list, and an answer from before a change was made is left out", async () => {
  /** @type {(value: unknown) => void} */
  let listed = () => {};
  let reads = 0;
  const { buttons, rows, pass, settle, page } = await opened({
    "/api/voice": () => {
      reads += 1;
      return reads === 1 ? known({ looking: true }) : reads === 2 ? new Promise((resolve) => (listed = resolve)) : known({ voices: [third, other, butler], pick: { id: other.id, name: "x", steady: 50 } });
    },
    "POST /api/voice/use": known({ pick: { id: other.id, name: "x", steady: 50 } }),
    "POST /api/voice/play": () => new Promise(() => {}),
  });
  await pass(1000);
  buttons("Use this one")[0].click();
  await settle();
  listed(known());
  await settle();
  assert.match(rows()[1], /In use$/, "the late answer would have put the old voice back in use");
  buttons("Play")[0].click();
  await settle();
  await pass(1000);
  assert.deepEqual([rows().length, page.querySelectorAll("#voice-list .voice-said")[0].textContent, buttons("Play").every((one) => one.disabled)], [3, "Getting it...", true]);
});

test("a play is followed by a fresh read, so the month's use and any trouble are right, and coming back clears what an old press said", async () => {
  let page = known({ trouble: "away" });
  const { buttons, text, pass, settle, page: dom, hide } = await opened({ "/api/voice": () => page, "POST /api/voice/play": { clip }, "POST /api/voice/use": replied(409, { error: "ElevenLabs didn't answer. Try again in a minute" }) });
  assert.match(text("voice-trouble"), /^ElevenLabs isn't answering/);
  page = known({ usage: { month: "2026-12", characters: 12_408, most: 140_000, costEstimateUsd: 0.496 } });
  buttons("Play")[0].click();
  await settle();
  await pass(1000);
  assert.deepEqual([text("voice-used"), text("voice-trouble")], ["12,408 of 140,000 characters this month, about $0.50", ""]);
  buttons("Use this one")[0].click();
  await settle();
  const said = () => dom.querySelectorAll("#voice-list .voice-said").map((one) => one.textContent);
  assert.deepEqual(said(), ["", "ElevenLabs didn't answer. Try again in a minute."]);
  await hide(true);
  await hide(false);
  assert.deepEqual(said(), ["", ""]);
});

test("a look that never ends is given up on after twenty tries", async () => {
  const { asked, pass, text } = await opened({ "/api/voice": known({ looking: true }) });
  await pass(60_000);
  assert.deepEqual([asked("/api/voice"), text("voice-looking")], [21, ""]);
});

test("the card's script reads one address, sends to five, and never writes HTML, a style or an address it was sent", () => {
  const script = readFileSync(new URL("./voice-card.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|\.style\b|createObjectURL/);
  assert.deepEqual([...new Set([...script.matchAll(/"(\/api\/[^"]*)"/g)].map((one) => one[1]))].sort(), ["/api/voice", "/api/voice/play", "/api/voice/use", "/api/voice/words", "/api/voice/words/play", "/api/voice/words/remove"]);
  assert.equal([...script.matchAll(/\bfetch\(/g)].length, 2);
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.voice-steady \{[^}]*min-height: 44px/);
  assert.match(css, /\nbutton \{\n {2}min-height: 44px;/);
});
