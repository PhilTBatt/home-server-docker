import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { buildApp } from "../../app.js";
import { readConfig, type Config } from "../../config.js";
import type { Modes } from "../modes/modes.js";
import { madeJpeg, segment } from "../notebook/stand-in.js";
import { posterSecurity } from "../mediapage/routes.js";
import { createJarvisDesk, type JarvisDesk } from "../wall/jarvis.js";
import { limits, partTypes } from "./format.js";
import { addressed, cleanPictures, versionPattern, withoutData } from "./pictures.js";
import { canvasPictureRead, cardSchema, jarvisNoPictures, noSuchPicture, phoneOnly, pictureCardSchema, pictureHeaders, picturesOff, picturesSwitchedOff, privateInGuest } from "./routes.js";
import { createCanvas, phoneKeptMs, type Card } from "./store.js";
import { madePng, madeUpDetails, pngChunk } from "./stand-in.js";

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const jarvisToken = "test-jarvis-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", JARVIS_API_TOKEN: jarvisToken };
const cardsOn = { CANVAS: "on", WALL_PREACT: "on" };
const on = { ...cardsOn, CANVAS_PICTURES: "on" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const jarvis = { authorization: `Bearer ${jarvisToken}` };
const wall = { authorization: `Bearer ${wallToken}` };
const login = { hub_token: "test-token-0123456789abcdef0123456789" };
const examples = new URL("../../../../.claude/skills/wall/examples/", import.meta.url);

type Mode = "normal" | "guest";

function modesAt(mode: { now: Mode }): Modes {
  return { view: () => ({ mode: mode.now, since: "2026-12-01T09:00:00.000Z", until: null, by: "phone", held: 0 }) } as unknown as Modes;
}

async function built(settings: Record<string, string> = on, more: { mode?: { now: Mode }; desk?: JarvisDesk; logger?: { write: (line: string) => void }; now?: () => number } = {}) {
  const config: Config = readConfig({ ...env, ...(more.mode === undefined ? {} : { MODES: "on" }), ...settings });
  return buildApp({ logger: more.logger === undefined ? false : ({ stream: more.logger } as never), config, modes: more.mode === undefined ? undefined : modesAt(more.mode), jarvisDesk: more.desk, canvas: createCanvas({ versionsFrom: 0 }) });
}

const png = madePng({ width: 4, height: 3, before: Object.values(madeUpDetails) });
const jpeg = madeJpeg({ width: 5, height: 2, comment: true });

function image(bytes: Buffer = png, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { type: "image", mime: bytes[0] === 0x89 ? "image/png" : "image/jpeg", data: bytes.toString("base64"), alt: "A made-up chart that rises", caption: "A made-up chart", ...fields };
}

function card(fields: Record<string, unknown> = {}, parts: unknown[] = [image()], beside?: unknown[]): Record<string, unknown> {
  return { version: 1, kind: "card", id: "room-plan", title: "Room plan", from: "claude-code", showOn: ["wall", "phone"], seconds: 120, private: false, ...fields, body: { parts, ...(beside === undefined ? {} : { beside }) } };
}

function steps(bytes: Buffer = jpeg): unknown[] {
  return [{ type: "steps", steps: [{ heading: "Find the input", text: "It's on the back.", image: { mime: "image/jpeg", data: bytes.toString("base64"), alt: "The back of a made-up box", caption: "The back" } }, { heading: "Press it", text: "Once." }] }];
}

function picturesIn(body: { parts: Record<string, unknown>[]; beside?: Record<string, unknown>[] }): Record<string, unknown>[] {
  return [...body.parts, ...(body.beside ?? [])].flatMap((part) => (part.type === "image" ? [part] : part.type === "steps" ? (part.steps as Record<string, unknown>[]).flatMap((step) => (step.image === undefined ? [] : [step.image as Record<string, unknown>])) : []));
}

test("CANVAS_PICTURES is off unless on, needs CANVAS, isn't a switch chore, and off leaves the config as it was", () => {
  assert.deepEqual(readConfig({ ...env, CANVAS: "on" }).canvas, { on: true });
  assert.deepEqual(readConfig({ ...env, CANVAS: "on", CANVAS_PICTURES: "off" }).canvas, { on: true });
  assert.deepEqual(readConfig({ ...env, CANVAS: "on", CANVAS_PICTURES: "on" }).canvas, { on: true, pictures: true });
  assert.equal(Object.keys(readConfig({ ...env, ...on }).features).length, 23);
  for (const extra of [{ CANVAS_PICTURES: "on" }, { CANVAS: "off", CANVAS_PICTURES: "on" }]) assert.throws(() => readConfig({ ...env, ...extra }), { message: "Settings in api/.env with a value that isn't allowed: CANVAS_PICTURES (on needs CANVAS=on too)" }, JSON.stringify(extra));
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...env, CANVAS: "on", CANVAS_PICTURES: value }), { message: "Settings in api/.env with a value that isn't allowed: CANVAS_PICTURES (off or on)" }, value);
});

test("off, POST /canvas takes what it took before: no pictures, the old schema and a 256 KB body, and the picture routes are 404s the wall's token can't reach", async () => {
  const app = await built(cardsOn);
  for (const payload of [card(), card({}, steps())]) {
    const reply = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, picturesOff]);
  }
  const odd = (await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [{ type: "photo" }]) })).json().problems as string[];
  assert.ok(odd.some((line) => line.startsWith("parts[0].type must be one of: ") && !line.includes("image")), "the old schema's part list, without image");
  const pictured = await built();
  const listed = (await pictured.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [{ type: "photo" }]) })).json().problems as string[];
  assert.ok(listed.some((line) => line.startsWith("parts[0].type must be one of: ") && line.includes("image")), "on, the full list");
  const big = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [{ type: "text", text: "a".repeat(300 * 1024) }]) });
  assert.equal(big.statusCode, 413, "the body limit is still 256 KB");
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [{ type: "text", text: "Hello" }]) });
  for (const [url, headers] of [["/wall/canvas/picture/room-plan/0?v=1", hub], ["/canvas/picture/claude-code/room-plan/0?v=1", hub], ["/canvas/picture/claude-code/room-plan/0?v=1", login]] as const) {
    const reply = await app.inject({ method: "GET", url, ...("hub_token" in headers ? { cookies: headers } : { headers }) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, picturesSwitchedOff], url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas/picture/room-plan/0?v=1", headers: wall })).statusCode, 401, "not a wall read while pictures are off");
  assert.ok(!JSON.stringify(cardSchema).includes("\"image\""), "the old schema has no pictures");
  assert.equal(canvasPictureRead, "GET /wall/canvas/picture/:card/:n");
});

test("on, both picture examples in the skill are taken once their file is filled in, with a PNG and with a JPEG, beside or alone", async () => {
  const app = await built();
  for (const name of ["image.json", "mixed-beside.json"]) {
    for (const bytes of [png, jpeg]) {
      const example = JSON.parse(readFileSync(new URL(name, examples), "utf8")) as { body: { parts: Record<string, unknown>[]; beside?: Record<string, unknown>[] } };
      for (const one of picturesIn(example.body)) {
        assert.equal(typeof one.file, "string", `${name} names a file`);
        delete one.file;
        Object.assign(one, { mime: bytes[0] === 0x89 ? "image/png" : "image/jpeg", data: bytes.toString("base64") });
      }
      const reply = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: example as unknown as Record<string, unknown> });
      assert.equal(reply.statusCode, 200, `${name}: ${reply.body}`);
      assert.ok(!reply.body.includes(bytes.toString("base64").slice(0, 40)), "the reply never carries the picture");
    }
  }
  const named = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(png, { file: "room-plan.png" })]) });
  assert.equal(named.statusCode, 400, "a file the MCP server didn't fill in is a field the format doesn't have");
  assert.deepEqual(partTypes.filter((type) => !JSON.stringify(pictureCardSchema).includes(`"${type}"`)), []);
});

test("a picture goes up cleaned: the wall and the phone name it by address, never inline, and get the cleaned bytes with nosniff, no-store and the posters' sandbox", async () => {
  const desk = createJarvisDesk();
  const app = await built(on, { desk });
  const sent = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(png)], [image(jpeg, { credit: "A made-up site" })]) });
  assert.deepEqual([sent.statusCode, sent.json()], [200, { shown: { wall: true, phone: true }, id: "room-plan", seconds: 120 }]);
  const onWall = await app.inject({ method: "GET", url: "/wall/canvas", headers: wall });
  const details = onWall.json().details as { body: { parts: Record<string, unknown>[]; beside: Record<string, unknown>[] } };
  const [first, second] = picturesIn(details.body);
  assert.deepEqual(first, { type: "image", mime: "image/png", alt: "A made-up chart that rises", caption: "A made-up chart", picture: "/wall/canvas/picture/room-plan/0?v=1", width: 4, height: 3 });
  assert.deepEqual(second, { type: "image", mime: "image/jpeg", alt: "A made-up chart that rises", caption: "A made-up chart", credit: "A made-up site", picture: "/wall/canvas/picture/room-plan/1?v=1", width: 5, height: 2 });
  const phone = (await app.inject({ method: "GET", url: "/canvas", cookies: login })).json().cards[0] as { body: { parts: Record<string, unknown>[]; beside: Record<string, unknown>[] } };
  assert.deepEqual(picturesIn(phone.body).map((one) => one.picture), ["/canvas/picture/claude-code/room-plan/0?v=1", "/canvas/picture/claude-code/room-plan/1?v=1"]);
  for (const read of [onWall.body, JSON.stringify(phone)]) {
    assert.ok(!read.includes("\"data\""), "no data field");
    assert.ok(!read.includes(png.toString("base64").slice(0, 24)) && !read.includes(jpeg.toString("base64").slice(0, 24)), "no base64");
  }
  for (const [url, headers, mime] of [["/wall/canvas/picture/room-plan/0?v=1", wall, "image/png"], ["/wall/canvas/picture/room-plan/1?v=1", wall, "image/jpeg"], ["/canvas/picture/claude-code/room-plan/0?v=1", hub, "image/png"]] as const) {
    const reply = await app.inject({ method: "GET", url, headers });
    assert.equal(reply.statusCode, 200, url);
    assert.equal(reply.headers["content-type"], mime);
    assert.equal(reply.headers["x-content-type-options"], "nosniff");
    assert.equal(reply.headers["cache-control"], "no-store");
    assert.equal(reply.headers["content-security-policy"], posterSecurity["content-security-policy"]);
    assert.doesNotMatch(reply.rawPayload.toString("latin1"), /made-up|GPS|Exif|comment/, `${url}: no hidden details`);
  }
  assert.deepEqual(pictureHeaders, { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "no-store" });
  const cleanPngBytes = (await app.inject({ method: "GET", url: "/wall/canvas/picture/room-plan/0?v=1", headers: wall })).rawPayload;
  assert.ok(cleanPngBytes.equals(madePng({ width: 4, height: 3 })), "the PNG is the picture with every other chunk gone");
  const cleanJpegBytes = (await app.inject({ method: "GET", url: "/canvas/picture/claude-code/room-plan/1?v=1", cookies: login })).rawPayload;
  assert.ok(cleanJpegBytes.equals(madeJpeg({ width: 5, height: 2, exif: false })), "the JPEG went through the notebook's cleanJpeg");
});

test("a card's JPEG goes through the notebook's allow list (patch 177): a phone's picture with Exif and a colour profile is taken, and only the frame, its tables, a plain JFIF header and the scan come back, with a JFIF thumbnail, a JFXX header and an odd segment dropped", async () => {
  const app = await built();
  const plain = madeJpeg({ width: 5, height: 2, exif: false });
  const withExif = madeJpeg({ width: 5, height: 2 });
  const profile = segment(0xe2, Buffer.from("ICC_PROFILE\u0000\u0001\u0001made-up phone profile", "latin1"));
  const phone = Buffer.concat([withExif.subarray(0, 20), profile, withExif.subarray(20)]);
  const thumbnail = segment(0xe0, Buffer.concat([Buffer.from("JFIF\u0000\u0001\u0001\u0000\u0000\u0001\u0000\u0001\u0001\u0001", "latin1"), Buffer.from([0x47, 0x50, 0x53])]));
  const odd = Buffer.concat([plain.subarray(0, 2), thumbnail, segment(0xe0, Buffer.from("JFXX\u0000\u0013made-up phone", "latin1")), segment(0xfd, Buffer.from("made-up phone", "latin1")), plain.subarray(20)]);
  for (const [n, bytes, left] of [[1, phone, plain], [2, odd, Buffer.concat([plain.subarray(0, 2), plain.subarray(20)])]] as const) {
    const sent = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(Buffer.from(bytes))]) });
    assert.equal(sent.statusCode, 200, String(n));
    const got = await app.inject({ method: "GET", url: `/canvas/picture/claude-code/room-plan/0?v=${n}`, headers: hub });
    assert.equal(got.statusCode, 200, String(n));
    assert.doesNotMatch(got.rawPayload.toString("latin1"), /Exif|GPS|ICC_PROFILE|JFXX|made-up/, String(n));
    assert.ok(got.rawPayload.equals(left), String(n));
  }
});

test("a step's picture is cleaned and named by address too, inside its step", async () => {
  const app = await built();
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "how-to" }, steps()) })).statusCode, 200);
  const body = (await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).json().details.body;
  assert.deepEqual(body.parts[0].steps[0].image, { mime: "image/jpeg", alt: "The back of a made-up box", caption: "The back", picture: "/wall/canvas/picture/how-to/0?v=1", width: 5, height: 2 });
  assert.equal(body.parts[0].steps[1].image, undefined);
  const reply = await app.inject({ method: "GET", url: "/wall/canvas/picture/how-to/0?v=1", headers: wall });
  assert.deepEqual([reply.statusCode, reply.headers["content-type"]], [200, "image/jpeg"]);
});

test("the wall's token reads a picture only while its card is showing on the wall, by its own number and version, and never a private one in guest mode", async () => {
  const mode: { now: Mode } = { now: "normal" };
  const desk = createJarvisDesk();
  const app = await built(on, { mode, desk });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
  const read = (url: string) => app.inject({ method: "GET", url, headers: wall });
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=1")).statusCode, 200);
  for (const url of ["/wall/canvas/picture/room-plan/1?v=1", "/wall/canvas/picture/room-plan/0?v=2", "/wall/canvas/picture/room-plan/0", "/wall/canvas/picture/room-plan/0?v=01", "/wall/canvas/picture/other/0?v=1", "/wall/canvas/picture/room-plan/2?v=1", "/wall/canvas/picture/Room-Plan/0?v=1", "/wall/canvas/picture/room-plan/0?v=x"]) {
    const reply = await read(url);
    assert.deepEqual([reply.statusCode, reply.json()], [404, noSuchPicture], url);
  }
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "phone-plan", showOn: ["phone"] }) });
  assert.equal((await read("/wall/canvas/picture/phone-plan/0?v=2")).statusCode, 404, "the sender's other card, on the phone only, is never the wall's");
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=1")).statusCode, 200, "and the showing card is still the wall's");
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=1")).statusCode, 404, "sent again, the old address is gone");
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=3")).statusCode, 200);
  await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", id: "note", title: "A note" }, [{ type: "text", text: "Back at 6" }]) });
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=3")).statusCode, 404, "another card on the wall, so this one's picture is shut");
  assert.equal((await app.inject({ method: "GET", url: "/canvas/picture/claude-code/room-plan/0?v=3", headers: hub })).statusCode, 200, "still on the phone");
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ private: true }) });
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=5")).statusCode, 200);
  mode.now = "guest";
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=5")).statusCode, 404, "private in guest mode");
  assert.equal((await app.inject({ method: "GET", url: "/canvas/picture/claude-code/room-plan/0?v=5", cookies: login })).statusCode, 404, "and not on the phone either");
  mode.now = "normal";
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  assert.equal((await read("/wall/canvas/picture/room-plan/0?v=5")).statusCode, 404, "closed, the wall reads no picture");
  const shut = await built({ ...on, WALL_PRIVATE_PAGES: "canvas" }, { mode });
  await shut.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
  assert.equal((await shut.inject({ method: "GET", url: "/wall/canvas/picture/room-plan/0?v=1", headers: wall })).statusCode, 200);
  mode.now = "guest";
  assert.equal((await shut.inject({ method: "GET", url: "/wall/canvas/picture/room-plan/0?v=1", headers: wall })).statusCode, 404, "a private card page keeps its pictures shut in guest mode");
});

test("the phone's picture route takes the hub's token or a login while the card is listed, never Jarvis's or the wall's", async () => {
  const at = { now: Date.now() };
  const desk = createJarvisDesk();
  const app = await built(on, { desk });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ showOn: ["phone"] }) });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "wall-only", showOn: ["wall"] }) });
  const url = "/canvas/picture/claude-code/room-plan/0?v=1";
  assert.equal((await app.inject({ method: "GET", url, headers: hub })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url, cookies: login })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url, headers: jarvis })).json(), phoneOnly);
  assert.equal((await app.inject({ method: "GET", url, headers: wall })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url })).statusCode, 401);
  for (const other of ["/canvas/picture/jarvis/room-plan/0?v=1", "/canvas/picture/claude-code/wall-only/0?v=2", "/canvas/picture/claude-code/room-plan/1?v=1", "/canvas/picture/someone/room-plan/0?v=1", "/canvas/picture/claude-code/room-plan/0?v=9"]) assert.deepEqual((await app.inject({ method: "GET", url: other, headers: hub })).json(), noSuchPicture, other);
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas/picture/wall-only/0?v=2", headers: wall })).statusCode, 200, "the wall-only card's picture is the wall's");
  const canvas = createCanvas();
  const cleaned = cleanPictures((card() as unknown as Card).body);
  canvas.put(card() as unknown as Card, at.now, cleaned.pictures);
  assert.ok(canvas.picture("claude-code", "room-plan", 0, at.now + phoneKeptMs - 1) !== null);
  assert.equal(canvas.picture("claude-code", "room-plan", 0, at.now + phoneKeptMs), null, "an hour on, it's gone with its card");
});

test("Jarvis doesn't send pictures, and a picture that can't be cleaned is refused in words without using a turn", async () => {
  const app = await built();
  for (const payload of [card({ from: "jarvis" }), card({ from: "jarvis" }, steps())]) {
    const reply = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, jarvisNoPictures]);
  }
  const broken = Buffer.from(png);
  broken[broken.length - 1] = (broken[broken.length - 1] as number) ^ 1;
  const bad = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(broken)]) });
  assert.deepEqual([bad.statusCode, bad.json()], [400, { error: "That card doesn't fit the format", problems: ["parts[0] (image): the PNG couldn't be read cleanly, so its hidden details couldn't be taken out; save it again as a plain PNG and send it once more"] }]);
  const trailing = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [{ type: "text", text: "Hi" }], [image(Buffer.concat([jpeg, Buffer.from([0, 0])]))]) });
  assert.deepEqual(trailing.json().problems, ["beside[0] (image): the JPEG couldn't be read cleanly, so its hidden details couldn't be taken out; save it again as a plain JPEG and send it once more"]);
  const sos = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const frame = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 8, 0x00, 0x02, 0x00, 0x06, 1, 1, 0x11, 0]);
  const twoFrames = Buffer.concat([jpeg.subarray(0, sos), frame, jpeg.subarray(sos)]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(twoFrames)]) })).json().problems, ["parts[0] (image): the JPEG couldn't be read cleanly, so its hidden details couldn't be taken out; save it again as a plain JPEG and send it once more"], "a second frame whose size isn't the one checked");
  const wrongSize = madePng({ width: 4, height: 3 });
  wrongSize.writeUInt32BE(5, 16);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(wrongSize)]) })).statusCode, 400);
  for (let i = 0; i < 10; i++) assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: `card-${i}`, showOn: ["phone"] }) })).statusCode, 200, String(i));
  const privateOne = await built(on, { mode: { now: "guest" } });
  assert.deepEqual((await privateOne.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ private: true }) })).json(), privateInGuest);
});

test("on, the body limit is the format's 4,400,000 bytes, enough for two of the biggest pictures, and over it is refused", async () => {
  const app = await built();
  const large = madePng({ width: 4, height: 3, before: [pngChunk("tEXt", Buffer.concat([Buffer.from("Comment\u0000", "latin1"), Buffer.alloc(400_000, 0x61)]))] });
  const taken = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(large)]) });
  assert.equal(taken.statusCode, 200, "over the old 256 KB, under the new limit");
  const over = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(png, { data: "A".repeat(limits.bodyBytes) })]) });
  assert.equal(over.statusCode, 413);
  const under = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(png, { data: "A".repeat(2_000_000) })]) });
  assert.equal(under.statusCode, 400, "under the limit, the format's own size rule answers");
  const other = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "a".repeat(300 * 1024), by: "words" } });
  assert.equal(other.statusCode, 413, "no other route's limit changes");
});

test("the store keeps the cleaned bytes and no base64, and names pictures in the same order the checks count them", () => {
  const body = (card({}, [image(png), ...steps()]) as unknown as Card).body;
  const stripped = withoutData(body);
  assert.ok(!JSON.stringify(stripped).includes("\"data\""));
  assert.deepEqual(addressed(stripped, [], () => "x"), stripped, "no pictures, the very same body");
  const cleaned = cleanPictures(body);
  assert.deepEqual(cleaned.pictures.map((one) => [one.mime, one.width, one.height]), [["image/png", 4, 3], ["image/jpeg", 5, 2]]);
  assert.equal(cleaned.stripped, Object.keys(madeUpDetails).length + 2);
  const named = addressed(stripped, cleaned.pictures, (n) => `#${n}`);
  assert.deepEqual(picturesIn(named as never).map((one) => one.picture), ["#0", "#1"]);
  const canvas = createCanvas();
  canvas.put(card() as unknown as Card, 1_000, cleanPictures((card() as unknown as Card).body).pictures);
  assert.ok(!JSON.stringify(canvas.find("claude-code", "room-plan", 1_001)).includes(png.toString("base64").slice(0, 24)));
});

test("a picture's version counts on from the clock when its store is made, so a restarted API never hands out an old address for a new picture, and two fresh stores never give the same first version", () => {
  const before = Date.now();
  const pictures = cleanPictures((card() as unknown as Card).body).pictures;
  const firsts = Array.from({ length: 50 }, () => {
    const canvas = createCanvas();
    canvas.put(card() as unknown as Card, before, pictures);
    return canvas.picture("claude-code", "room-plan", 0, before)?.version ?? 0;
  });
  assert.equal(new Set(firsts).size, firsts.length, "made in the same millisecond, two stores still differ");
  assert.ok(firsts.every((version) => version > before && versionPattern.test(String(version))), "past the clock, and still a version the picture routes take");
  const canvas = createCanvas();
  canvas.put(card() as unknown as Card, before, pictures);
  const first = canvas.picture("claude-code", "room-plan", 0, before)?.version ?? 0;
  canvas.put(card() as unknown as Card, before, pictures);
  assert.equal(canvas.picture("claude-code", "room-plan", 0, before)?.version, first + 1, "sent again, the next version");
});

test("the logs hold counts, bytes, sizes and types, never a picture, its alt text, caption or credit", async () => {
  const lines: string[] = [];
  const app = await built(on, { logger: { write: (line: string) => void lines.push(line) } });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, [image(png)], [image(jpeg, { credit: "A made-up site" })]) });
  const broken = Buffer.from(png);
  broken[broken.length - 1] = (broken[broken.length - 1] as number) ^ 1;
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "bad" }, [image(broken)]) });
  await app.inject({ method: "GET", url: "/wall/canvas/picture/room-plan/0?v=1", headers: wall });
  const canvasLines = lines.map((line) => JSON.parse(line) as { canvas?: unknown }).filter((line) => line.canvas !== undefined).map((line) => line.canvas);
  assert.deepEqual(canvasLines, [
    { from: "claude-code", id: "room-plan", parts: ["image", "image"], wall: true, phone: true, replaced: false, dropped: 0, pictures: [{ type: "png", bytes: madePng({ width: 4, height: 3 }).length, width: 4, height: 3 }, { type: "jpeg", bytes: madeJpeg({ width: 5, height: 2, exif: false }).length, width: 5, height: 2 }], stripped: Object.keys(madeUpDetails).length + 2 },
    { refused: "picture not clean", from: "claude-code", lines: 1 },
  ]);
  const all = lines.join("\n");
  for (const hidden of ["made-up", "A made-up chart", "A made-up site", png.toString("base64").slice(0, 24), "test-token", wallToken]) assert.ok(!all.includes(hidden), hidden);
});

test("with the hub locked down, the wall's token can't read a picture either", async () => {
  const { createLockdown, lockdownPath } = await import("../lockdown/lockdown.js");
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "canvas-pictures-lockdown-"))) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config: readConfig({ ...env, ...on, LOCKDOWN: "on" }), lockdown, canvas: createCanvas({ versionsFrom: 0 }) });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas/picture/room-plan/0?v=1", headers: wall })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/lockdown", headers: hub, payload: { by: "voice" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas/picture/room-plan/0?v=1", headers: wall })).statusCode, 423);
});
