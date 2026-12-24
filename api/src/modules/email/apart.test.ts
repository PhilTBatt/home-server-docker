import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { apartFile, createApart, hereMostBytes, notRead, wordsApart } from "./apart.js";
import { emailKit } from "./look-stand-in.js";
import { standInMail } from "./stand-in.js";
import type { MailPart } from "./types.js";
import { fetchParts, wordsOf } from "./words.js";
import { holder, leaf } from "./words-stand-in.js";

const code = (text: string) => new URL(`data:text/javascript,${encodeURIComponent(`import { parentPort } from "node:worker_threads"; ${text}`)}`);
const ready = 'parentPort.postMessage("ready");';
const stuck = `parentPort.on("message", ({ id, given }) => { if (given.root.partId === "stuck") for (;;) {} parentPort.postMessage({ id, words: { text: given.root.partId, links: [], pictures: [], hiddenWords: 0, cut: false, attachments: 0 } }); }); ${ready}`;
const given = (partId: string, text = "Hello") => ({ root: leaf("text/plain", text, { partId }), got: [] });
const nothing = async () => null;

test("an email's words are the same read apart as read here, its later parts fetched first", async () => {
  const later = leaf("text/html", "", { data: null, attachmentId: "later", size: 40 });
  const roots: MailPart[] = [leaf("text/plain", "Caf\u00e9 on Friday?"), leaf("text/html", '<style>.x{display:none}</style><p class="x">no</p><p>Yes <a href="https://a.example/">here</a></p>'), holder("multipart/alternative", [leaf("text/plain", "Hello there"), later]), holder("multipart/mixed", [leaf("text/plain", "One"), leaf("text/plain", "Two"), leaf("application/pdf", "x", { filename: "a.pdf" })])];
  const asked: string[] = [];
  const part = async (id: string) => (asked.push(id), Buffer.from("<p>Hello there, you</p>"));
  const mine = createApart();
  for (const root of roots) assert.deepEqual(await wordsApart({ root }, part, false, mine), await wordsOf({ root }, part));
  assert.deepEqual(asked, ["later", "later"]);
  assert.deepEqual(await wordsApart({ root: null }, nothing, false, mine), await wordsOf({ root: null }, nothing));
  assert.equal(mine.state(), "idle");
  mine.stop();
  assert.equal(mine.state(), "off");
});

test("one that takes too long is given up on, the hub answers others meanwhile, and the next is read by a new hand", async () => {
  const mine = createApart({ file: code(stuck), ms: 300 });
  const told: unknown[] = [];
  mine.note((facts) => void told.push(facts));
  let turns = 0;
  const turning = setInterval(() => (turns += 1), 10);
  const [first, second, third] = await Promise.all([mine.read(given("stuck", "private words")), mine.read(given("second")), mine.read(given("soon"), true)]);
  clearInterval(turning);
  assert.deepEqual([first, second.text, third.text], [notRead(), "second", "soon"]);
  assert.ok(turns >= 10, `only ${turns} turns`);
  assert.deepEqual(told, [{ email: "not read", why: "too slow", bytes: 13 }]);
  mine.stop();
});

test("the one he's waiting for goes ahead of the ones being sorted", async () => {
  const mine = createApart({ file: code(stuck), ms: 5_000 });
  const order: string[] = [];
  await Promise.all([...["a", "b", "c"].map((id) => mine.read(given(id)).then((words) => order.push(words.text))), mine.read(given("his"), true).then((words) => order.push(words.text))]);
  assert.deepEqual(order, ["his", "a", "b", "c"]);
  mine.stop();
});

test("a hand that dies half way loses only the email it was reading", async () => {
  const mine = createApart({ file: code(`parentPort.on("message", ({ id, given }) => { if (given.root.partId === "bad") throw new Error("no"); parentPort.postMessage({ id, words: given.root.partId === "odd" ? null : { text: "fine", links: [], pictures: [], hiddenWords: 0, cut: false, attachments: 0 } }); }); ${ready}`) });
  assert.deepEqual([await mine.read(given("bad")), await mine.read(given("odd")), (await mine.read(given("good"))).text], [notRead(), notRead(), "fine"]);
  mine.stop();
});

test("if it can't start, small emails are read here and big ones aren't read, and it's tried again later", async () => {
  for (const file of [code("nonsense nonsense"), new URL("./no-such-file.js", import.meta.url), code("setInterval(() => undefined, 1000);")]) {
    let at = 1_000;
    const mine = createApart({ file, startMs: 400, againMs: 60_000, now: () => at });
    const [small, big] = await Promise.all([mine.read(given("a", "Hello there")), mine.read(given("b", "x ".repeat(hereMostBytes / 2 + 10)))]);
    assert.deepEqual([small.text, big, mine.state()], ["Hello there", notRead(), "here"]);
    at += 60_000;
    assert.equal(mine.state(), "off");
    mine.stop();
  }
});

test("a lockdown stops it at once and nothing it was given comes back", async () => {
  const mine = createApart({ file: code(stuck), ms: 5_000 });
  const reads = [mine.read(given("stuck")), mine.read(given("next"))];
  const ended = Promise.allSettled(reads);
  await new Promise((resolve) => setTimeout(resolve, 150));
  mine.stop();
  assert.deepEqual((await ended).map((one) => one.status === "rejected" && (one.reason as Error).name), ["EmailShut", "EmailShut"]);
  assert.equal(mine.state(), "off");
});

test("it's let go when there's nothing to read, holds none of the hub's settings and never keeps the hub from ending", async () => {
  const mine = createApart({ file: code(`parentPort.on("message", ({ id }) => parentPort.postMessage({ id, words: { text: JSON.stringify(process.env), links: [], pictures: [], hiddenWords: 0, cut: false, attachments: 0 } })); ${ready}`), idleMs: 50 });
  process.env.A_MADE_UP_KEY = "sesame";
  assert.equal((await mine.read(given("a"))).text, "{}");
  delete process.env.A_MADE_UP_KEY;
  for (let tries = 0; tries < 100 && mine.state() !== "off"; tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(mine.state(), "off");
  const script = `import { apart } from ${JSON.stringify(new URL("./apart.js", import.meta.url).href)}; const words = await apart.read({ root: { partId: "0", mimeType: "text/plain", filename: "", headers: [], size: 2, data: "SGk", attachmentId: null, parts: [] }, got: [] }); console.log(words.text, apart.state());`;
  assert.equal(execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 20_000 }).trim(), "Hi idle");
});

test("one that can't be read is still judged by its sender, subject and first words, listed if they say so, and says so when it's opened", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const tangled = `<p>Please pay by 4 January.</p>${"<div>".repeat(3_000)}`;
  const kit = emailKit({ mail: [standInMail({ id: "gas", at: at - 3_600_000, from: "River Gas <bills@rivergas.example>", subject: "Your gas bill is overdue", html: tangled })] });
  await kit.looked();
  assert.deepEqual(kit.email.important.ranked().map((one) => one.key), ["a-gas"]);
  const signal = AbortSignal.timeout(10_000);
  const view = await kit.email.opening.view("a-gas", signal);
  assert.deepEqual([view?.readable, view?.text, view?.subject], [false, "", "Your gas bill is overdue"]);
  assert.equal(await kit.email.opening.pulled("a-gas", signal), "unreadable");
  await kit.email.close();
});

test("only the hand that reads apart, and the tests, take an email's words out in the hub's own thread", () => {
  const folder = fileURLToPath(new URL(".", import.meta.url));
  const users = readdirSync(folder).filter((name) => name.endsWith(".js") && !name.endsWith(".test.js") && !name.endsWith("stand-in.js") && /\bwords(?:Of|Given)\b.* from "\.\/words\.js"/.test(readFileSync(join(folder, name), "utf8")));
  assert.deepEqual(users.sort(), ["apart-worker.js", "apart.js"]);
  assert.match(apartFile.href, /apart-worker\.js$/);
});

test("only an email's own words are fetched for it, twelve at most, however many parts it has", async () => {
  const many = holder("multipart/mixed", Array.from({ length: 30 }, (_, i) => leaf(i % 2 === 0 ? "text/plain" : "image/png", "", { data: null, attachmentId: `p${i}` })));
  const { got } = await fetchParts(many, async () => null);
  assert.deepEqual(got.map(([id]) => id), Array.from({ length: 12 }, (_, i) => `p${i * 2}`));
});

test("a hand that runs out of memory, even growing one giant look-up table, loses only that email and never the hub, whatever memory the hub's own settings allow", { timeout: 120_000 }, async () => {
  const hogs = { things: "const all = []; for (let i = 0; ; i += 1) all.push({ i, said: 'k' + i });", table: "const all = new Map(); for (let i = 0; ; i += 1) all.set(i, { i });" };
  const script = (hog: string) => `import { createApart } from ${JSON.stringify(new URL("./apart.js", import.meta.url).href)};
    const given = (partId) => ({ root: { partId, mimeType: "text/plain", filename: "", headers: [], size: 2, data: "SGk", attachmentId: null, parts: [] }, got: [] });
    const file = new URL("data:text/javascript," + encodeURIComponent(${JSON.stringify(`import { parentPort } from "node:worker_threads"; parentPort.on("message", ({ id, given }) => { if (given.root.partId === "hog") { ${hog} } parentPort.postMessage({ id, words: { text: "fine", links: [], pictures: [], hiddenWords: 0, cut: false, attachments: 0 } }); }); ${ready}`)}));
    const mine = createApart({ file, ms: 60_000 });
    const whys = [];
    let most = 0;
    mine.note((facts) => whys.push(facts.why));
    const watching = setInterval(() => (most = Math.max(most, process.memoryUsage().rss)), 20);
    const words = await mine.read(given("hog"));
    const next = await mine.read(given("next"));
    clearInterval(watching);
    mine.stop();
    console.log(JSON.stringify({ given: words.unreadable, next: next.text, whys, small: most < 1_200_000_000 }));`;
  for (const [name, hog] of Object.entries(hogs)) {
    for (const NODE_OPTIONS of ["", "--max-old-space-size=4096"]) {
      const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script(hog)], { env: { ...process.env, NODE_OPTIONS }, timeout: 60_000 });
      assert.deepEqual(JSON.parse(stdout), { given: true, next: "fine", whys: ["too much memory"], small: true }, `${name} ${NODE_OPTIONS}`);
    }
  }
});
