// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { flowOfRecords, flowOfText, hasWebNfc, isNfcView, listenForTags, nfcFlows, repeatGuard, runFlow, scanTrouble, textsOf, unsavedLine, writeTag } from "./nfc.js";

const fixture = JSON.parse('{"flows":["up","leave","bedtime"],"tags":{"up":"homehub:up","leave":"homehub:leave","bedtime":"homehub:bedtime"}}');

/**
 * @param {string} text
 * @param {string} [encoding]
 * @returns {import("./nfc.js").TextRecord}
 */
function textRecord(text, encoding = "utf-8") {
  const bytes = encoding === "utf-16" ? new Uint8Array(new Uint16Array([...text].map((c) => c.charCodeAt(0))).buffer) : new TextEncoder().encode(text);
  return { recordType: "text", encoding, data: new DataView(bytes.buffer) };
}

/**
 * @param {{ mode?: string | null, set?: import("./nfc.js").SetResult, morning?: "up" | "skipped" | "failed", train?: string | null }} [given]
 */
function fakeHub(given = {}) {
  /** @type {string[]} */
  const calls = [];
  /** @type {import("./nfc.js").FlowHub} */
  const hub = {
    mode: async () => (calls.push("mode"), given.mode === undefined ? "normal" : given.mode),
    setMode: async (mode) => (calls.push(`set ${mode}`), given.set ?? { ok: true }),
    morningUp: async () => (calls.push("morning"), given.morning ?? "skipped"),
    nextTrain: async () => (calls.push("train"), given.train === undefined ? null : given.train),
  };
  return { hub, calls };
}

test("the API's real GET /nfc reply is taken, and anything else isn't", () => {
  assert.equal(isNfcView(fixture), true);
  const bad = [null, [], "up", {}, { flows: fixture.flows }, { ...fixture, more: 1 }, { ...fixture, flows: ["up", "leave"] }, { ...fixture, flows: ["leave", "up", "bedtime"] }, { ...fixture, flows: ["up", "leave", "shutdown"] }, { ...fixture, tags: [] }, { ...fixture, tags: { ...fixture.tags, up: 5 } }, { ...fixture, tags: { ...fixture.tags, up: "homehub:UP" } }, { ...fixture, tags: { ...fixture.tags, up: "https://example.org/" } }, { ...fixture, tags: { ...fixture.tags, extra: "homehub:extra" } }];
  for (const reply of bad) assert.equal(isNfcView(reply), false, JSON.stringify(reply));
});

test("a tag names a flow only by its exact fixed text", () => {
  assert.equal(flowOfText("homehub:up", fixture), "up");
  assert.equal(flowOfText("homehub:leave", fixture), "leave");
  assert.equal(flowOfText("homehub:bedtime", fixture), "bedtime");
  for (const text of ["", "up", "homehub:", "HOMEHUB:UP", " homehub:up", "homehub:up ", "homehub:up\n", "homehub:upx", "homehub:shutdown", `homehub:up${" ".repeat(70)}`]) assert.equal(flowOfText(text, fixture), null, JSON.stringify(text));
});

test("only text records are read, in their own encoding, and bad bytes are skipped", () => {
  assert.deepEqual(textsOf([textRecord("homehub:up")]), ["homehub:up"]);
  assert.deepEqual(textsOf([textRecord("homehub:up", "utf-16")]), ["homehub:up"]);
  assert.deepEqual(textsOf([{ recordType: "url", data: textRecord("homehub:up").data }, { recordType: "text" }]), []);
  assert.deepEqual(textsOf([{ recordType: "text", encoding: "utf-8", data: new DataView(new Uint8Array([0xff, 0xfe, 0xfd]).buffer) }]), []);
  assert.deepEqual(textsOf([{ recordType: "text", encoding: "no-such-encoding", data: textRecord("homehub:up").data }]), []);
  assert.deepEqual(textsOf([textRecord("x".repeat(300))]), [], "a long record isn't even decoded");
  assert.equal(flowOfRecords([{ recordType: "url", data: textRecord("homehub:leave").data }, textRecord("hello"), textRecord("homehub:leave")], fixture), "leave");
  assert.equal(flowOfRecords([], fixture), null);
});

test("Web NFC counts only on a secure page with the reader there", () => {
  class Reader {}
  assert.equal(hasWebNfc({ isSecureContext: true, NDEFReader: Reader }), true);
  assert.equal(hasWebNfc({ isSecureContext: false, NDEFReader: Reader }), false);
  assert.equal(hasWebNfc({ isSecureContext: true }), false);
  assert.equal(hasWebNfc({ isSecureContext: true, NDEFReader: {} }), false);
});

test("the same tag again within five seconds does nothing, another tag or later does", () => {
  const fresh = repeatGuard();
  assert.equal(fresh("up", 1_000), true);
  assert.equal(fresh("up", 5_999), false);
  assert.equal(fresh("leave", 6_000), true);
  assert.equal(fresh("up", 6_500), true);
  assert.equal(fresh("up", 11_499), false);
  assert.equal(fresh("up", 11_500), true);
  assert.equal(fresh("up", 100), true, "a clock that went back counts as new");
});

test("I'm up tells the morning, ends bedtime and nothing else", async () => {
  const sleeping = fakeHub({ mode: "bedtime", morning: "up" });
  assert.equal(await runFlow("up", sleeping.hub), "Good morning. The wake-up won't ring. Bedtime's over.");
  assert.deepEqual(sleeping.calls, ["mode", "morning", "set normal"]);
  const awake = fakeHub({ mode: "coding" });
  assert.equal(await runFlow("up", awake.hub), "Good morning. Nothing to change.");
  assert.deepEqual(awake.calls, ["mode", "morning"], "never switches a mode that isn't bedtime");
  assert.equal(await runFlow("up", fakeHub({ mode: "off", morning: "up" }).hub), "Good morning. The wake-up won't ring.");
  assert.equal(await runFlow("up", fakeHub({ mode: "bedtime", morning: "failed", set: { why: "Modes are switched off" } }).hub), "Good morning. Couldn't tell the morning. Couldn't end bedtime: Modes are switched off.");
});

test("leaving now turns away mode on and gives the next train", async () => {
  const home = fakeHub({ train: "Next train 08:12, platform 2: On time." });
  assert.equal(await runFlow("leave", home.hub), "Away mode's on. Next train 08:12, platform 2: On time.");
  assert.deepEqual(home.calls, ["mode", "set away", "train"]);
  const gone = fakeHub({ mode: "away" });
  assert.equal(await runFlow("leave", gone.hub), "Already away.");
  assert.deepEqual(gone.calls, ["mode", "train"]);
  assert.equal(await runFlow("leave", fakeHub({ mode: "off", train: "Next train 08:12: Cancelled." }).hub), "Modes are switched off, so away mode can't go on. Next train 08:12: Cancelled.");
  assert.equal(await runFlow("leave", fakeHub({ set: { why: "Something went wrong" } }).hub), "Couldn't start away mode: Something went wrong.");
});

test("a mode the hub switched but couldn't save is said beside what each tag did", async () => {
  /** @type {import("./nfc.js").SetResult} */
  const set = { ok: true, unsaved: true };
  assert.equal(await runFlow("up", fakeHub({ mode: "bedtime", set }).hub), `Good morning. Bedtime's over. ${unsavedLine}`);
  assert.equal(await runFlow("leave", fakeHub({ set, train: "Next train 08:12: On time." }).hub), `Away mode's on. ${unsavedLine} Next train 08:12: On time.`);
  assert.equal(await runFlow("bedtime", fakeHub({ set }).hub), `Bedtime. Night. ${unsavedLine}`);
});

test("bedtime starts bedtime once", async () => {
  const up = fakeHub({ mode: "gaming" });
  assert.equal(await runFlow("bedtime", up.hub), "Bedtime. Night.");
  assert.deepEqual(up.calls, ["mode", "set bedtime"]);
  const already = fakeHub({ mode: "bedtime" });
  assert.equal(await runFlow("bedtime", already.hub), "Already bedtime.");
  assert.deepEqual(already.calls, ["mode"]);
  assert.equal(await runFlow("bedtime", fakeHub({ mode: "off" }).hub), "Modes are switched off, so bedtime can't start.");
  assert.equal(await runFlow("bedtime", fakeHub({ set: { why: "No" } }).hub), "Couldn't start bedtime: No.");
});

test("in guest mode, or with the mode unreadable, no flow does anything", async () => {
  for (const flow of nfcFlows) {
    const guest = fakeHub({ mode: "guest", morning: "up", train: "Next train 08:12." });
    assert.match(await runFlow(flow, guest.hub), /^Guest mode is on, so the tags do nothing/);
    assert.deepEqual(guest.calls, ["mode"]);
    const unknown = fakeHub({ mode: null });
    assert.equal(await runFlow(flow, unknown.hub), "Couldn't check the mode, so nothing changed.");
    assert.deepEqual(unknown.calls, ["mode"]);
  }
});

class FakeReader {
  constructor() {
    /** @type {Record<string, (event: any) => void>} */
    this.listeners = {};
    /** @type {AbortSignal | null} */
    this.scanned = null;
    /** @type {string[]} */
    this.written = [];
    this.hang = false;
  }
  /** @param {{ signal: AbortSignal }} options */
  async scan(options) {
    this.scanned = options.signal;
  }
  /** @param {string} text @param {{ signal: AbortSignal }} options */
  write(text, options) {
    if (!this.hang) {
      this.written.push(text);
      return Promise.resolve();
    }
    return new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(new Error("aborted"))));
  }
  /** @param {string} type @param {(event: any) => void} listener */
  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }
}

test("listening runs a known tag's flow once, says when a tag isn't known, and stays quiet while writing or stopped", async () => {
  const reader = new FakeReader();
  const stop = new AbortController();
  /** @type {string[]} */
  const seen = [];
  let writing = false;
  let clock = 0;
  await listenForTags(reader, fixture, { signal: stop.signal, onFlow: (flow) => seen.push(flow), onUnknown: () => seen.push("unknown"), onError: () => seen.push("error"), writing: () => writing, now: () => clock });
  assert.equal(reader.scanned, stop.signal);
  const read = (/** @type {any} */ event) => reader.listeners.reading(event);
  read({ message: { records: [textRecord("homehub:bedtime")] } });
  clock = 1_000;
  read({ message: { records: [textRecord("homehub:bedtime")] } });
  read({ message: { records: [textRecord("hello")] } });
  read({});
  reader.listeners.readingerror({});
  writing = true;
  read({ message: { records: [textRecord("homehub:up")] } });
  writing = false;
  stop.abort();
  read({ message: { records: [textRecord("homehub:up")] } });
  reader.listeners.readingerror({});
  assert.deepEqual(seen, ["bedtime", "unknown", "unknown", "error"]);
});

test("writing a tag writes only a fixed tag text, and gives up after its time", async () => {
  const reader = new FakeReader();
  assert.equal(await writeTag(reader, "homehub:up"), "written");
  assert.equal(await writeTag(reader, "anything else"), "failed");
  assert.deepEqual(reader.written, ["homehub:up"]);
  reader.hang = true;
  assert.equal(await writeTag(reader, "homehub:leave", 20), "timed out");
  const broken = new FakeReader();
  broken.write = async () => {
    throw new Error("no");
  };
  assert.equal(await writeTag(broken, "homehub:leave"), "failed");
});

test("a reader that won't start is said in plain words, never the browser's own message", () => {
  assert.match(scanTrouble({ name: "NotAllowedError", message: "secret words" }), /site settings/);
  assert.match(scanTrouble({ name: "NotSupportedError" }), /no NFC/);
  assert.match(scanTrouble({ name: "NotReadableError" }), /NFC on/);
  for (const error of [null, "x", new Error("words"), { name: "Other" }]) assert.equal(scanTrouble(error), "Couldn't start listening for tags.");
});
