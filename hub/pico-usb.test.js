// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { PicoFault, deviceKind, lookAt, openSerial, pickPico, putOn, readOwn, runOn, stopIt } from "./pico-usb.js";
import { pluggedIn } from "./pico-usb-rig.js";

/** @param {string} name */
async function api(name) {
  const built = await build({ entryPoints: [new URL(`../api/src/modules/gadgets/${name}`, import.meta.url).pathname], bundle: true, format: "esm", platform: "node", packages: "external", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const { secretsText, setupText } = await api("pico-setup.ts");
const { manifestOf, programTexts } = await api("pico.ts");
const secrets = secretsText({ wifiName: "HOME-NET", wifiPassword: "a password never shown", address: "192.0.2.10" }, { server: "your-server", token: "example-board-token", root: "ZXhhbXBsZS1yb290", since: 0 });
const setupFor = (/** @type {string[]} */ parts) => setupText(secrets, manifestOf(parts), programTexts, { id: "controller-1", name: "Sofa controller", kind: "controller", parts });

/** @param {(pico: ReturnType<typeof pluggedIn>, open: () => ReturnType<typeof openSerial>) => Promise<void>} work */
async function withPico(work) {
  const pico = pluggedIn();
  /** @type {Awaited<ReturnType<typeof openSerial>>[]} */
  const links = [];
  try {
    await work(pico, async () => {
      const link = await openSerial((await pico.usb.getDevices())[0]);
      links.push(link);
      return link;
    });
  } finally {
    pico.stop();
    for (const link of links) await link.close();
  }
}

test("on real MicroPython in the simulated Pico: the serial port's control part is claimed before its data part, a program that's busy is stopped, and code runs one piece after another with what it printed", async () => {
  await withPico(async (pico, open) => {
    const link = await open();
    assert.deepEqual(pico.claimed, [0, 1], "Android's own serial driver lets go of both only when the first is asked for");
    await stopIt(link);
    assert.deepEqual(await lookAt(link), { machine: "Raspberry Pi Pico with RP2040", wifi: false, gadget: false, own: [] });
    await link.send("print('busy')\nwhile True:\n    pass\n\x04");
    await stopIt(link);
    assert.equal(await runOn(link, "print('one £')\nprint('two')\n"), "one £\ntwo\n");
    assert.equal(await runOn(link, "print('three')"), "three\n");
    await assert.rejects(runOn(link, "print('before')\nraise ValueError('no room')"), (/** @type {any} */ problem) => problem instanceof PicoFault && problem.why === "failed" && problem.message === "ValueError: no room");
    assert.equal(await runOn(link, "print('still there')"), "still there\n");
    await assert.rejects(runOn(link, `x = (\n${"y = 1\n".repeat(400)}`), (/** @type {any} */ problem) => problem.why === "failed");
    assert.equal(await runOn(link, "print('and after that')"), "and after that\n");
  });
});

test("his own files are told from a gadget's, only the ones setting up would lose are named, and they're read back exactly", async () => {
  await withPico(async (_pico, open) => {
    const link = await open();
    await stopIt(link);
    const mine = `# my pad\nname = "caf\u00e9"\n${"print('key')\n".repeat(60)}`;
    const save = (/** @type {string} */ name, /** @type {string} */ text) => runOn(link, `with open(${JSON.stringify(name)}, "w") as file:\n    file.write(${JSON.stringify(text)})\n`);
    await save("main.py", mine);
    await save("notes.txt", "stays");
    assert.deepEqual([(await lookAt(link)).own, (await lookAt(link)).gadget], [["main.py"], false]);
    assert.equal(await readOwn(link, ["main.py"]), mine);
    await runOn(link, 'import os\nos.remove("main.py")\nos.mkdir("a")\n');
    assert.deepEqual((await lookAt(link)).own, [], "an empty folder is nothing to lose");
    await save("a/one.py", "x = 1\n");
    await save("secrets.py", 'WIFI = "mine"\n');
    assert.deepEqual((await lookAt(link)).own, ["secrets.py", "a/one.py"]);
    assert.equal(await readOwn(link, ["secrets.py", "a/one.py"]), '# ==== secrets.py ====\nWIFI = "mine"\n\n# ==== a/one.py ====\nx = 1\n\n');
    await runOn(link, 'with open("a/raw", "wb") as file:\n    file.write(b"\\xff\\xfe")\n');
    assert.match(await readOwn(link, ["a/raw"]), /isn't words/);
    await save("secrets.py", secrets);
    assert.deepEqual((await lookAt(link)).own, [], "the hub's own set-up, stopped part way, isn't his");
    await save("slot", "{}");
    assert.deepEqual([(await lookAt(link)).own, (await lookAt(link)).gadget], [[], true]);
  });
});

test("the biggest set-up file the hub makes goes on whole, says how far it's got, restarts the Pico, and what's on it afterwards is what was sent", async () => {
  await withPico(async (pico, open) => {
    const link = await open();
    await stopIt(link);
    const text = setupFor(["screen"]);
    /** @type {number[]} */
    const shares = [];
    /** @type {number[]} */
    const wrote = [];
    await putOn(link, text, (share) => shares.push(share), (files) => wrote.push(files));
    const files = [...text.matchAll(/^ {4}("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),$/gm)].map(([, name, body]) => [JSON.parse(name), JSON.parse(body)]);
    assert.deepEqual([shares.at(-1), shares.every((share, at) => at === 0 || share > shares[at - 1]), Math.max(...wrote)], [1, true, files.length]);
    await link.close();
    for (let gone = 0; gone < 400 && pico.restarts() === 0; gone += 1) await new Promise((done) => setTimeout(done, 10));
    assert.equal(pico.restarts(), 1);
    const again = await open();
    await stopIt(again);
    assert.equal((await lookAt(again)).gadget, true);
    const { createHash } = await import("node:crypto");
    const sums = await runOn(again, `import hashlib, binascii\nfor name in ${JSON.stringify(files.map(([name]) => name))}:\n    with open(name, "rb") as file:\n        print(name, binascii.hexlify(hashlib.sha256(file.read()).digest()).decode())\n`);
    assert.equal(sums, files.map(([name, body]) => `${name} ${createHash("sha256").update(body).digest("hex")}\n`).join(""));
  });
});

test("a Pico that goes away is said to be gone, with how far it got, and one that never answers is told from it", async () => {
  await withPico(async (_pico, open) => {
    const link = await open();
    await stopIt(link);
    await assert.rejects(runOn(link, "import machine\nmachine.reset()"), (/** @type {any} */ problem) => problem.why === "lost");
  });
  await withPico(async (_pico, open) => {
    const link = await open();
    await stopIt(link);
    await assert.rejects(putOn(link, 'import machine\nFILES = {\n    "one": "1",\n    "two": "2",\n}\nimport time\nprint("wrote", "one")\ntime.sleep_ms(50)\nmachine.reset()\n', () => {}, () => {}), (/** @type {any} */ problem) => problem.why === "lost" && problem.message === "1 of 2");
  });
  const quiet = { byte: async () => null, waiting: () => 0, forget() {}, send: async () => {}, close: async () => {} };
  await assert.rejects(stopIt(quiet), (/** @type {any} */ problem) => problem.why === "stuck");
});

test("the one Pico he's allowed is used without asking, two or none asks, only a Pico is offered, and closing Chrome's list says nothing was picked", async () => {
  const device = (/** @type {number} */ productId, vendorId = 0x2e8a) => /** @type {any} */ ({ vendorId, productId });
  assert.deepEqual([device(5), device(3), device(15), device(12), device(5, 0x1234)].map(deviceKind), ["python", "rp2040", "rp2350", "other", "other"]);
  /** @type {any[]} */
  const asked = [];
  const usb = (/** @type {any[]} */ known, picks = device(5)) => ({ getDevices: async () => known, requestDevice: async (/** @type {any} */ ask) => (asked.push(ask), picks ?? Promise.reject(new DOMException("No device selected.", "NotFoundError"))) });
  const one = device(5);
  assert.equal(await pickPico(usb([one, device(12)])), one);
  assert.equal(asked.length, 0);
  await pickPico(usb([device(5), device(5)]));
  await pickPico(usb([]));
  assert.deepEqual(asked, [{ filters: [{ vendorId: 0x2e8a }] }, { filters: [{ vendorId: 0x2e8a }] }]);
  await assert.rejects(pickPico(usb([], null)), (/** @type {any} */ problem) => problem instanceof PicoFault && problem.why === "none");
});

test("a Pico Android won't hand over is shut again and said to be taken, and one with no serial port isn't written to", async () => {
  let shut = 0;
  const faces = [{ interfaceNumber: 0, alternate: { interfaceClass: 2, interfaceSubclass: 2, endpoints: [] } }, { interfaceNumber: 1, alternate: { interfaceClass: 10, endpoints: [{ direction: "in", type: "bulk", endpointNumber: 2 }, { direction: "out", type: "bulk", endpointNumber: 2 }] } }];
  const device = (/** @type {object} */ more) => /** @type {any} */ ({ opened: false, configuration: { interfaces: faces }, open: async () => {}, close: async () => void (shut += 1), claimInterface: async () => Promise.reject(new DOMException("Unable to claim interface.", "NetworkError")), ...more });
  await assert.rejects(openSerial(device({})), (/** @type {any} */ problem) => problem.why === "taken");
  assert.equal(shut, 1);
  await assert.rejects(openSerial(device({ open: async () => Promise.reject(new Error("denied")) })), (/** @type {any} */ problem) => problem.why === "taken");
  await assert.rejects(openSerial(device({ configuration: { interfaces: [] } })), (/** @type {any} */ problem) => problem.why === "strange");
});
