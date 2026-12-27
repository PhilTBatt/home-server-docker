import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openRig, rigNow, RigProblem, type RigMail } from "./open-stand-in.js";
import { canRead, createOpened, gmailLink, openedKeptMs, openedMost, openedView, safeOneClick } from "./opened.js";
import { standInSite } from "./outside-stand-in.js";
import { createPictures, mailPictureType, pictureMostBytes, picturesKeptMs, picturesMost } from "./pictures.js";

const signal = new AbortController().signal;
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const gif = Buffer.from("GIF89a....", "latin1");
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]);

function made(mail: readonly RigMail[]) {
  const rig = openRig(mail);
  const state = { at: rigNow, guest: false, locked: false };
  const opened = createOpened({ box: rig.box, readers: rig.readers, guest: () => state.guest, locked: () => state.locked, now: () => state.at });
  return { rig, state, opened };
}

test("opening an email shows who it's really from, its words and where its links go, and marks it read", async () => {
  const { rig, opened } = made([{ id: "m1", threadId: "t9", name: "Bank", address: "x@elsewhere.example", subject: "Hi", text: "Some words", links: [{ words: "your account", host: "evil.example", address: "https://evil.example/", hides: "bank.example" }], pictures: [{ address: "https://shop.example/a.png", alt: "" }], pretending: "It says it's a bank", oneClick: "https://elsewhere.example/u" }]);
  const one = await opened.open("a-m1", signal);
  assert.ok(one !== null);
  await opened.read(one, signal);
  assert.deepEqual(rig.labels("a-m1"), ["INBOX"]);
  assert.deepEqual(openedView(one, { to: "x@elsewhere.example", note: "note" }), {
    key: "a-m1", from: "Bank", address: "x@elsewhere.example", domain: "elsewhere.example", checked: "passed", to: "a", label: "Home", subject: "Hi", at: new Date(rigNow - 3_600_000).toISOString(), inbox: true, secret: false, warn: "It says it's a bank",
    readable: true, text: "Some words", cut: false, hiddenWords: 0, attachments: 0, pictures: 1, links: [{ words: "your account", host: "evil.example", address: "https://evil.example/", hides: "bank.example" }],
    gmail: "https://mail.google.com/mail/?authuser=me%40home.example#all/t9", unsubscribe: "archive-only", replyTo: "x@elsewhere.example", replyNote: "note",
  });
  await opened.read(one, signal);
  assert.equal(rig.count("label"), 1);
  assert.equal(await opened.open("a-none", signal), null);
  assert.equal(await opened.open("c-m1", signal), null);
});

test("an email that couldn't be read says so, and one with no words in it doesn't", () => {
  const words = { text: "", links: [], pictures: [], hiddenWords: 0, cut: false, attachments: 0 };
  assert.deepEqual([canRead(words), canRead({ ...words, text: "Hi", cut: true }), canRead({ ...words, cut: true }), canRead({ ...words, unreadable: true })], [true, true, false, false]);
});

test("Gmail not marking it read doesn't stop it being opened", async () => {
  const { rig, opened } = made([{ id: "m1" }]);
  const one = await opened.open("a-m1", signal);
  rig.fail("label", () => new RigProblem(503, true));
  await opened.read(one as NonNullable<typeof one>, signal);
  assert.deepEqual(rig.labels("a-m1"), ["INBOX", "UNREAD"]);
});

test("one press to unsubscribe is offered only from a sender who's proved and isn't pretending", () => {
  const rig = openRig([{ id: "yes", oneClick: "https://shop.example/u" }, { id: "no" }, { id: "failed", oneClick: "https://shop.example/u", checks: "failed" }, { id: "unsure", oneClick: "https://shop.example/u", checks: "not-checked" }]);
  const headOf = (id: string) => rig.readers.headOf({ account: "a", id, threadId: "t", labels: [], at: 1, snippet: "", headers: [], root: null }, "");
  assert.deepEqual(safeOneClick(headOf("yes"), false), { address: "https://shop.example/u", host: "shop.example" });
  assert.deepEqual([safeOneClick(headOf("yes"), true), safeOneClick(headOf("no"), false), safeOneClick(headOf("failed"), false), safeOneClick(headOf("unsure"), false)], [null, null, null, null]);
});

test("an email in spam or the bin has no Gmail link, since that page can't open one", () => {
  assert.equal(gmailLink("me@home.example", { threadId: "t1", labels: ["SPAM"] }), null);
  assert.equal(gmailLink("me@home.example", { threadId: "t1", labels: ["TRASH"] }), null);
  assert.equal(gmailLink("m+e@home.example", { threadId: "t1", labels: [] }), "https://mail.google.com/mail/?authuser=m%2Be%40home.example#all/t1");
});

test("the words are held for 10 minutes and 8 emails at most, in memory only", async () => {
  const { rig, state, opened } = made(Array.from({ length: 10 }, (_one, at) => ({ id: `m${at}` })));
  await opened.open("a-m0", signal);
  await opened.open("a-m0", signal);
  assert.equal(rig.count("whole"), 1);
  state.at += openedKeptMs;
  opened.tidy();
  assert.equal(opened.held().mails, 0);
  for (let at = 0; at < 10; at += 1) await opened.open(`a-m${at}`, signal);
  assert.equal(opened.held().mails, openedMost);
});

test("a lockdown and guest mode empty it at once, and an email being read as it happens is thrown away", async () => {
  for (const why of ["locked", "guest"] as const) {
    const { rig, state, opened } = made([{ id: "m1" }, { id: "m2" }]);
    await opened.open("a-m1", signal);
    await opened.head("a-m1", signal);
    state[why] = true;
    opened.tidy();
    assert.deepEqual(opened.held(), { mails: 0, heads: 0 }, why);
    state[why] = false;
    const go = rig.pause();
    const reading = opened.open("a-m2", signal);
    while (rig.count("whole") < 2) await new Promise((resolve) => setTimeout(resolve, 2));
    opened.clear();
    go();
    await assert.rejects(reading, /locked or given to a guest/);
    assert.equal(opened.held().mails, 0);
  }
});

const sites = new Set<{ close(): Promise<void> }>();
after(async () => {
  for (const site of sites) await site.close().catch(() => undefined);
});

async function shown(answers: Record<string, Buffer | number>, addresses: string[], more: { guest?: () => boolean; locked?: () => boolean } = {}) {
  const site = await standInSite("shop.example", (asked, reply) => {
    const answer = answers[asked.url] ?? 404;
    if (typeof answer === "number") reply.writeHead(answer).end("no");
    else reply.writeHead(200, { "content-type": "image/svg+xml" }).end(answer);
  });
  sites.add(site);
  const state = { at: rigNow };
  const pictures = createPictures({ guest: more.guest ?? (() => false), locked: more.locked ?? (() => false), lookup: async (host) => (host === "home.example" ? ["192.168.1.1"] : ["93.184.215.14"]), request: site.request, now: () => state.at });
  const got = await pictures.show("a-m1", addresses.map((address, at) => ({ address, alt: `picture ${at}` })), signal);
  return { site, pictures, got, state };
}

test("a picture is told by its own first bytes, whatever the sender calls it, and never an SVG or a page", async () => {
  assert.deepEqual([jpeg, png, gif, webp].map(mailPictureType), ["image/jpeg", "image/png", "image/gif", "image/webp"]);
  for (const other of ["<svg xmlns='http://www.w3.org/2000/svg'/>", "<!doctype html>", "%PDF-1.7", ""]) assert.equal(mailPictureType(Buffer.from(other)), null);
  const { site, pictures, got } = await shown({ "/a": jpeg, "/b": Buffer.from("<svg/>"), "/c": gif }, ["https://shop.example/a", "https://shop.example/b", "https://shop.example/c", "https://shop.example/gone", "http://shop.example/a", "https://home.example/a", "https://192.168.1.1/a"]);
  await site.close();
  assert.deepEqual(got.map((one) => one.alt), ["picture 0", "picture 2"]);
  assert.deepEqual(got.map((one) => pictures.take(one.id)), [{ type: "image/jpeg", body: jpeg }, { type: "image/gif", body: gif }]);
  assert.ok(got.every((one) => /^[0-9a-f]{32}$/.test(one.id)));
  assert.equal(pictures.take("0".repeat(32)), null);
});

test("twelve pictures at most, 3 MB each and 12 MB an email, each asked for once", async () => {
  const big = Buffer.concat([jpeg, Buffer.alloc(pictureMostBytes - jpeg.length)]);
  const many = Array.from({ length: 20 }, (_one, at) => `https://shop.example/${at}`);
  const small = await shown(Object.fromEntries(many.map((_one, at) => [`/${at}`, png])), [...many, many[0]]);
  await small.site.close();
  assert.equal(small.got.length, picturesMost);
  assert.equal(small.site.asked.length, picturesMost);
  const heavy = await shown({ "/0": Buffer.concat([big, Buffer.alloc(1)]), ...Object.fromEntries(Array.from({ length: 6 }, (_one, at) => [`/${at + 1}`, big])) }, many.slice(0, 7));
  await heavy.site.close();
  assert.equal(heavy.got.length, 4);
  assert.equal(heavy.pictures.held().bytes, 4 * pictureMostBytes);
});

test("pictures go after 5 minutes, and at once at a lockdown or for a guest; pressing again meanwhile asks nobody", async () => {
  const state = { guest: false, locked: false };
  const { site, pictures, got, state: clock } = await shown({ "/a": jpeg }, ["https://shop.example/a"], { guest: () => state.guest, locked: () => state.locked });
  const again = await pictures.show("a-m1", [{ address: "https://shop.example/a", alt: "" }], signal);
  assert.deepEqual([again, site.asked.length], [got, 1]);
  state.guest = true;
  assert.equal(pictures.take(got[0].id), null);
  state.guest = false;
  const next = await pictures.show("a-m1", [{ address: "https://shop.example/a", alt: "" }], signal);
  clock.at += picturesKeptMs;
  assert.equal(pictures.take(next[0].id), null);
  state.locked = true;
  assert.deepEqual(await pictures.show("a-m1", [{ address: "https://shop.example/a", alt: "" }], signal), []);
  await site.close();
  assert.equal(site.asked.length, 2);
});

test("when not one picture came, pressing again really asks again", async () => {
  const site = await standInSite("shop.example", (_asked, reply) => void reply.writeHead(200).end(jpeg));
  sites.add(site);
  let online = false;
  const lookup = async () => (online ? ["93.184.215.14"] : Promise.reject(new Error("no internet")));
  const pictures = createPictures({ guest: () => false, locked: () => false, lookup, request: site.request, now: () => rigNow });
  const press = () => pictures.show("a-m1", [{ address: "https://shop.example/a", alt: "" }], signal);
  assert.deepEqual(await press(), []);
  online = true;
  assert.equal((await press()).length, 1);
  await site.close();
});
