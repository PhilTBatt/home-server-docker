// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bootedSays, chromeSays, faultSays, fetchSays, heardMostMs, heardSays, plainSays, restartedSays, silentSays, tapSays, usbSays, waitSays } from "./gadgets-put.js";
import { flashStart, pageBytes } from "./pico-boot.js";
import { bootPico, uf2 } from "./pico-boot-rig.js";
import { wifiKey } from "./wifi-kept.js";
import { forgetsSays, setupName, unsavedSays } from "./gadgets-pico.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pageReplies } from "./page-replies.js";

const at = "2026-12-14T08:05:00.000Z";
const added = "2026-12-14T08:00:00.000Z";
const newest = "0123456789ab";
const older = "ba9876543210";
const fits = { kinds: [{ id: "test", name: "Test board", parts: ["run"], says: "Runs code." }, { id: "camera", name: "Camera", parts: [], says: "An eye." }], parts: [{ id: "run", name: "Run my code", kinds: ["test"] }], options: [], rootThere: true };
const quiet = { runs: null, heardAt: null, ready: false, allowed: 0, last: null, board: null };
const board = { id: "test-1", name: "Bench board", kind: "test", heardAt: null, from: null, seen: [], buttons: {}, changed: [], defaults: {}, inMenu: {}, names: [], parts: ["run"], version: newest, addedAt: added, tokenAt: added, update: quiet };
const program = 'FILES = {\n    "secrets.py": "x",\n    "main.py": "y",\n}\n';
const phone = "Mozilla/5.0 (Linux; Android 10; K) Chrome/150.0.0.0 Mobile Safari/537.36";
const wifi = { name: "HOME-NET", password: "made up words", address: "192.168.50.2" };
const lookedAt = (/** @type {{ machine?: string, wifi?: number, gadget?: number, own?: string[] }} */ { machine = "Raspberry Pi Pico W with RP2040", wifi: air = 1, gadget = 0, own = /** @type {string[]} */ ([]) } = {}) => `${JSON.stringify([machine, air === 1, gadget === 1, own])}\r\n`;

/**
 * @param {{ look?: string, main?: string, put?: (() => { out: string, wrong?: string, gone?: boolean }), productId?: number, dead?: boolean }} how
 */
function pretendPico(how = {}) {
  /** @type {number[]} */
  const from = [];
  /** @type {string[]} */
  const ran = [];
  /** @type {(() => void) | null} */
  let wake = null;
  let mode = "raw";
  let taken = "";
  let gone = false;
  const tell = (/** @type {string} */ text) => {
    from.push(...Buffer.from(text, "latin1"));
    wake?.();
  };
  const answer = (/** @type {string} */ code) => {
    ran.push(code);
    if (code.includes("os.uname()")) return { out: how.look ?? lookedAt() };
    if (code.startsWith("import sys\nnames = ")) return { out: how.main ?? "" };
    return how.put?.() ?? { out: "wrote secrets.py\r\nwrote main.py\r\nSet up. Restarting.\r\n", gone: true };
  };
  const take = (/** @type {number} */ byte) => {
    const one = String.fromCharCode(byte);
    if (mode === "paste") {
      if (byte !== 4) {
        taken += one;
        if (taken.length % 128 === 0) tell("\x01");
        return;
      }
      mode = "raw";
      const { out, wrong = "", gone: left = false } = /** @type {{ out: string, wrong?: string, gone?: boolean }} */ (answer(taken));
      tell(`\x04${out}`);
      if (left) {
        gone = true;
        wake?.();
      } else tell(`\x04${wrong}\x04>`);
      return;
    }
    taken += one;
    if (taken.endsWith("\x05A\x01")) {
      mode = "paste";
      taken = "";
      tell("R\x01\x80\x00\x01");
    } else if (byte === 1 && !taken.endsWith("A\x01") && how.dead !== true) tell("raw REPL; CTRL-B to exit\r\n>");
  };
  const face = (/** @type {number} */ number, /** @type {number} */ kind) => ({ interfaceNumber: number, alternate: { interfaceClass: kind, interfaceSubclass: 2, interfaceProtocol: 0, endpoints: [{ direction: "in", type: "bulk", endpointNumber: 2 }, { direction: "out", type: "bulk", endpointNumber: 2 }] } });
  const lost = () => Promise.reject(new DOMException("gone", "NetworkError"));
  const device = {
    vendorId: 0x2e8a,
    productId: how.productId ?? 5,
    opened: false,
    configuration: { interfaces: [face(0, 2), face(1, 10)] },
    open: async () => void (device.opened = true),
    close: async () => {
      device.opened = false;
      wake?.();
    },
    claimInterface: async () => {},
    controlTransferOut: async () => ({ status: "ok" }),
    async transferIn() {
      while (from.length === 0) {
        if (gone || !device.opened) return lost();
        await new Promise((/** @type {(value?: unknown) => void} */ done) => (wake = () => done()));
      }
      return { status: "ok", data: new DataView(new Uint8Array(from.splice(0)).buffer) };
    },
    async transferOut(/** @type {number} */ _to, /** @type {Uint8Array} */ bytes) {
      if (gone) return lost();
      for (const byte of bytes) take(byte);
      return { status: "ok", bytesWritten: bytes.length };
    },
  };
  return { device, ran, puts: () => ran.filter((code) => code === program).length };
}

const usbOf = (/** @type {() => any[]} */ known, /** @type {any} */ picks = null) => ({ getDevices: async () => known(), requestDevice: async () => picks ?? Promise.reject(new DOMException("none", "NotFoundError")) });
const reply = (/** @type {object} */ more = {}) => ({ gadgets: [{ ...board, ...more }], most: 16, asking: null });

/**
 * @param {any} usb
 * @param {Record<string, unknown>} [more]
 * @param {string} [userAgent]
 * @param {Map<string, string>} [kept]
 */
async function setUpPage(usb, more = {}, userAgent = phone, kept = new Map()) {
  const page = await openPage({ features: { sensors: true }, around: { localStorage: storage(kept), navigator: { vibrate: () => true, userAgent, ...(usb === null ? {} : { usb }) } }, replies: { ...pageReplies(), "/api/gadgets": reply(), "/api/gadgets/pico": fits, "POST /api/gadgets/test-1/setup": { id: "test-1", name: setupName, text: program, version: newest }, ...more } });
  await page.open("gadgets");
  await page.click(page.byId("gadgets-list").children[0].querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Set it up"));
  return page;
}
/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */
const storage = (/** @type {Map<string, string>} */ kept) => ({ getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, value), removeItem: (/** @type {string} */ key) => void kept.delete(key) });
const fill = (/** @type {Page} */ page) => {
  page.byId("gadgets-wifi-name").value = wifi.name;
  page.byId("gadgets-wifi-password").value = wifi.password;
  page.byId("gadgets-address").value = wifi.address;
};
const putIt = async (/** @type {Page} */ page) => {
  fill(page);
  page.byId("gadgets-setup-form").requestSubmit();
  await page.settle();
  await page.pass(200, 20);
};
const mints = (/** @type {Page} */ page) => page.asks.filter((one) => one.method === "POST").map((one) => [one.path, one.body]);
const steps = (/** @type {Page} */ page) => ["find", "copy", "wifi", "heard"].map((one) => page.byId(`gadgets-put-${one}`).dataset.state).join(" ");
const says = (/** @type {Page} */ page) => page.text("gadgets-put-says");

test("on a phone that can talk to a Pico, one tap makes its program, puts it on, restarts it and waits for the hub to hear it and give it the rest, and the Wi-Fi's password is off the page at once", async () => {
  const pico = pretendPico();
  const page = await setUpPage(usbOf(() => [pico.device]));
  assert.equal(page.byId("gadgets-setup-form").querySelector("p").textContent, usbSays);
  assert.deepEqual([page.shown("gadgets-put-go"), page.text("gadgets-setup-go"), page.byId("gadgets-setup-go").className], [true, "Make a file for a laptop instead", "rl-button gp-back"]);
  await putIt(page);
  assert.deepEqual(mints(page), [["/api/gadgets/test-1/setup", { wifiName: wifi.name, wifiPassword: wifi.password, address: wifi.address }]]);
  assert.equal(["gadgets-wifi-name", "gadgets-wifi-password", "gadgets-address"].map((id) => page.byId(id).value).join(""), "");
  assert.equal(pico.puts(), 1);
  assert.deepEqual([steps(page), says(page), page.shown("gadgets-put"), page.shown("gadgets-put-again")], ["done done now next", waitSays, true, false]);
  assert.equal(pico.device.opened, false, "the Pico is let go of, so nothing stops its new program");
  page.replies["/api/gadgets"] = reply({ tokenAt: at, update: { ...quiet, runs: older, heardAt: at, ready: true, allowed: 600 } });
  await page.pass(4_100);
  assert.deepEqual([steps(page), says(page)], ["done done done now", fetchSays]);
  page.replies["/api/gadgets"] = reply({ tokenAt: at, update: { ...quiet, runs: newest, heardAt: "2026-12-14T08:06:00.000Z" } });
  await page.pass(4_100);
  assert.deepEqual([steps(page), says(page)], ["done done done done", heardSays]);
  page.byId("gadgets-sheet").close();
  await page.settle();
  assert.equal(page.text("gadgets-status").includes(unsavedSays), false, "it's on the Pico, so nothing's lost");
});

test("a laptop, a browser that can't reach USB and a camera board keep the file as it was", async () => {
  const pico = pretendPico();
  for (const [usb, agent] of /** @type {[any, string][]} */ ([[null, phone], [usbOf(() => [pico.device]), "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0"]])) {
    const page = await setUpPage(usb, {}, agent);
    assert.deepEqual([page.shown("gadgets-put-go"), page.text("gadgets-setup-go"), page.byId("gadgets-setup-go").className], [false, "Make the file", "primary gp-go"]);
    assert.match(page.byId("gadgets-setup-form").querySelector("p").textContent, /^This makes one file/);
    assert.equal(page.text("gadgets-new-laptop") === chromeSays, usb === null, "only a phone is told that Chrome could");
    await putIt(page);
    assert.equal(page.shown("gadgets-file"), true);
  }
  assert.deepEqual(pico.ran, []);
  const camera = await setUpPage(usbOf(() => [pico.device]), { "/api/gadgets": reply({ kind: "camera", parts: [], version: undefined }) });
  assert.deepEqual([camera.shown("gadgets-put-go"), camera.text("gadgets-setup-go")], [false, "Make the file"]);
});

test("nothing is asked of the hub until a Pico that can use it has answered, so the token it has goes on working", async () => {
  for (const [usb, words] of /** @type {[any, string][]} */ ([
    [usbOf(() => []), faultSays.none],
    [usbOf(() => [pretendPico({ look: lookedAt({ wifi: 0 }) }).device]), plainSays],
    [usbOf(() => [pretendPico({ dead: true }).device]), faultSays.stuck],
  ])) {
    const page = await setUpPage(usb);
    await putIt(page);
    await page.pass(6_000, 100);
    assert.deepEqual([says(page), mints(page), page.shown("gadgets-put-again")], [words, [], true]);
  }
});

test("a file of his own is never written over without a tap: it names it, offers a copy, and only Replace it goes on", async () => {
  const pico = pretendPico({ look: lookedAt({ own: ["main.py"] }), main: "print('mine')\r\n" });
  const page = await setUpPage(usbOf(() => [pico.device]));
  /** @type {Blob[]} */
  const kept = [];
  const own = URL.createObjectURL;
  URL.createObjectURL = (/** @type {any} */ blob) => `blob:https://hub.home/${kept.push(blob)}`;
  try {
    await putIt(page);
    assert.deepEqual([page.shown("gadgets-put-own"), pico.puts(), mints(page)], [true, 0, []]);
    assert.equal(page.text("gadgets-put-own-files"), "main.py");
    await page.click("gadgets-put-keep");
    assert.equal(await kept[0].text(), "print('mine')\n");
  } finally {
    URL.createObjectURL = own;
  }
  await page.click("gadgets-put-replace");
  await page.pass(200, 20);
  assert.deepEqual([pico.puts(), page.shown("gadgets-put-own"), says(page)], [1, false, waitSays]);
});

test("a Pico that restarts before anything's written asks for one tap, since Chrome won't know it again; one that goes part way through says to put its lead back; and both go on with the same file", async () => {
  const first = pretendPico({ put: () => ({ out: "", gone: true }) });
  const second = pretendPico({ put: () => ({ out: "wrote secrets.py\r\n", gone: true }) });
  const third = pretendPico();
  const all = [first, second, third];
  let up = 0;
  let asked = 0;
  const page = await setUpPage({ getDevices: async () => [], requestDevice: async () => (asked += 1, all[up].device) });
  await putIt(page);
  assert.deepEqual([first.puts(), says(page), page.text("gadgets-put-again"), page.shown("gadgets-put-again"), first.device.opened], [1, restartedSays, "Carry on", true, false]);
  up = 1;
  await page.click("gadgets-put-again");
  await page.pass(200, 20);
  assert.deepEqual([second.puts(), says(page), page.text("gadgets-put-again")], [1, faultSays.lost, "Try again"]);
  up = 2;
  await page.click("gadgets-put-again");
  await page.pass(200, 20);
  assert.deepEqual([third.puts(), says(page), mints(page).length, asked], [1, waitSays, 1, 3]);
});

test("what the hub or the Pico says went wrong is said as it is, and Try again carries on", async () => {
  const pico = pretendPico();
  const page = await setUpPage(usbOf(() => [pico.device]), { "POST /api/gadgets/test-1/setup": () => replied(500, { error: "It couldn't be saved" }) });
  await putIt(page);
  assert.deepEqual([says(page), pico.puts(), page.shown("gadgets-put-again")], ["Couldn't make its program: It couldn't be saved.", 0, true]);
  page.replies["POST /api/gadgets/test-1/setup"] = offline;
  await page.click("gadgets-put-again");
  await page.pass(200, 20);
  assert.equal(says(page), "Couldn't reach the API.");
  const full = await setUpPage(usbOf(() => [pretendPico({ put: () => ({ out: "wrote secrets.py\r\n", wrong: "Traceback (most recent call last):\r\nOSError: 28\r\n" }) }).device]));
  await putIt(full);
  assert.equal(says(full), "The Pico couldn't take it. It said: OSError: 28");
});

test("one that's never heard is said to be after five minutes, with what its light means; one heard but not updated says to tap Update now; and shutting the sheet stops it all", async () => {
  const page = await setUpPage(usbOf(() => [pretendPico().device]));
  await putIt(page);
  await page.pass(heardMostMs + 5_000, 2_000);
  assert.equal(says(page), silentSays);
  const late = await setUpPage(usbOf(() => [pretendPico().device]));
  await putIt(late);
  late.replies["/api/gadgets"] = reply({ tokenAt: at, update: { ...quiet, runs: older, heardAt: at, ready: true } });
  await late.pass(4_100);
  assert.equal(says(late), tapSays);
  const slow = pretendPico();
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  const shut = await setUpPage(usbOf(() => [slow.device]), { "POST /api/gadgets/test-1/setup": () => new Promise((done) => (answer = done)) });
  await putIt(shut);
  shut.byId("gadgets-sheet").close();
  await shut.settle();
  answer({ id: "test-1", name: setupName, text: program, version: newest });
  await shut.settle();
  assert.deepEqual([slow.puts(), slow.device.opened], [0, false]);
  assert.match(shut.text("gadgets-status"), new RegExp(`^${unsavedSays.slice(0, 20)}`), "its old token's gone, so he's told");
});

const python = [{ at: flashStart, bytes: new Uint8Array(pageBytes).fill(0x42) }];

test("a new Pico with its button held gets MicroPython first, then one tap on Carry on does the rest, with nothing typed again", async () => {
  for (const chip of /** @type {const} */ (["rp2040", "rp2350"])) {
    const bare = bootPico(chip);
    const pico = pretendPico();
    /** @type {any[]} */
    let there = [bare.device];
    const page = await setUpPage(usbOf(() => there, pico.device), { [`/api/gadgets/pico/python/${chip}`]: new Response(uf2(chip, python)) });
    assert.equal(page.shown("gadgets-new-phone"), true);
    await putIt(page);
    assert.deepEqual([says(page), page.shown("gadgets-put-python"), page.byId("gadgets-put-python").dataset.state, page.text("gadgets-put-again")], [bootedSays, true, "done", "Carry on"]);
    assert.deepEqual([bare.flash[0], bare.restarted, mints(page)], [0x42, true, []]);
    there = [];
    await page.click("gadgets-put-again");
    await page.pass(200, 20);
    assert.deepEqual([pico.puts(), steps(page), page.byId("gadgets-put-python").dataset.state, says(page)], [1, "done done now next", "done", waitSays]);
  }
});

test("MicroPython the hub couldn't get is said and nothing on the Pico is touched; a Pico that has it already never shows the step", async () => {
  const bare = bootPico("rp2040");
  const page = await setUpPage(usbOf(() => [bare.device]), { "/api/gadgets/pico/python/rp2040": () => replied(502, { error: "The hub couldn't get it" }) });
  await putIt(page);
  assert.deepEqual([says(page), bare.flash[0], bare.device.opened, page.text("gadgets-put-again")], ["Couldn't get MicroPython: The hub couldn't get it.", 0xff, false, "Try again"]);
  const had = await setUpPage(usbOf(() => [pretendPico().device]));
  await putIt(had);
  assert.equal(had.shown("gadgets-put-python"), false);
});

test("the Wi-Fi is kept on the phone only with the box ticked and only once a Pico has joined with it, then it's used by itself without ever showing the password, and Forget them wipes it", async () => {
  /** @type {Map<string, string>} */
  const kept = new Map();
  const heard = reply({ tokenAt: at, update: { ...quiet, runs: newest, heardAt: at } });
  const plain = await setUpPage(usbOf(() => [pretendPico().device]), {}, phone, kept);
  assert.deepEqual([plain.shown("gadgets-wifi-remember"), plain.byId("gadgets-wifi-tick").checked, plain.text("gadgets-setup-forgets")], [true, false, forgetsSays]);
  await putIt(plain);
  plain.replies["/api/gadgets"] = heard;
  await plain.pass(4_100);
  assert.deepEqual([says(plain), kept.size], [heardSays, 0]);

  const page = await setUpPage(usbOf(() => [pretendPico().device]), {}, phone, kept);
  page.byId("gadgets-wifi-tick").checked = true;
  await putIt(page);
  assert.equal(kept.size, 0, "a wrong password is never kept");
  page.replies["/api/gadgets"] = heard;
  await page.pass(4_100);
  assert.deepEqual([[...kept.keys()], JSON.parse(kept.get(wifiKey) ?? "")], [[wifiKey], { wifiName: wifi.name, wifiPassword: wifi.password, address: wifi.address }]);

  const next = await setUpPage(usbOf(() => [pretendPico().device]), {}, phone, kept);
  assert.deepEqual([next.shown("gadgets-wifi-kept"), next.shown("gadgets-wifi-typed"), next.shown("gadgets-address-typed"), next.shown("gadgets-wifi-remember"), next.shown("gadgets-setup-forgets")], [true, false, false, false, false]);
  assert.match(next.text("gadgets-wifi-kept-name"), /HOME-NET/);
  assert.equal(next.byId("gadgets-sheet").textContent.includes(wifi.password), false);
  assert.equal(next.byId("gadgets-wifi-password").value, "");
  next.byId("gadgets-setup-form").requestSubmit();
  await next.settle();
  await next.pass(200, 20);
  assert.deepEqual(mints(next), [["/api/gadgets/test-1/setup", { wifiName: wifi.name, wifiPassword: wifi.password, address: wifi.address }]]);

  const last = await setUpPage(usbOf(() => [pretendPico().device]), {}, phone, kept);
  await last.click("gadgets-wifi-forget");
  assert.deepEqual([kept.size, last.shown("gadgets-wifi-typed"), last.shown("gadgets-wifi-kept"), last.shown("gadgets-wifi-remember")], [0, true, false, true]);
  last.byId("gadgets-setup-form").requestSubmit();
  await last.settle();
  assert.deepEqual(mints(last), [], "nothing's left to send");
});

test("what's kept is only read on a phone that can put a program on, and something else under its name is passed over", async () => {
  const good = JSON.stringify({ wifiName: wifi.name, wifiPassword: wifi.password, address: wifi.address });
  const laptop = await setUpPage(null, {}, phone, new Map([[wifiKey, good]]));
  assert.deepEqual([laptop.shown("gadgets-wifi-kept"), laptop.shown("gadgets-wifi-remember"), laptop.shown("gadgets-new-phone")], [false, false, false]);
  for (const bad of ["{", "null", "7", JSON.stringify({ wifiName: 4, wifiPassword: "made up words", address: wifi.address }), JSON.stringify({ wifiName: "A", wifiPassword: "made up words", address: "8.8.8.8" })]) {
    const page = await setUpPage(usbOf(() => []), {}, phone, new Map([[wifiKey, bad]]));
    assert.deepEqual([page.shown("gadgets-wifi-kept"), page.shown("gadgets-wifi-typed")], [false, true], bad);
  }
});

test("logging this phone out wipes the Wi-Fi kept on it", async () => {
  const kept = new Map([[wifiKey, "{}"]]);
  const page = await setUpPage(usbOf(() => []), { "POST /api/auth/logout": {} }, phone, kept);
  await page.click("logout");
  assert.equal(kept.has(wifiKey), false);
});
