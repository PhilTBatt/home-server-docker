import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { readConfig } from "./config.js";
import { badNameWords, bothWords, jarvisPicturesWords, mostPictureBytes, noFolderWords, pictureFolder, pictureName, picturesOffWords, readAll, sniffed, withPictures } from "./pictures.js";
import { buildServer, canvasTools, jarvisCanvasTools, pictureWords, showDescription, type CanvasTools } from "./tools.js";

type Reply = { id: number; result?: { content: Array<{ type: string; text: string }>; isError?: boolean; tools?: { name: string; description?: string }[] }; error?: { message: string } };

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("made-up picture bytes, not a real image", "latin1")]);
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("made-up jpeg bytes", "latin1")]);

function fakeApi() {
  const calls: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  const get: ApiGet = async (path) => {
    calls.push(`GET ${path}`);
    return { ok: true };
  };
  const post: ApiPost = async (path, body) => {
    calls.push(`POST ${path}`);
    if (body !== undefined) bodies.push(body);
    return { shown: { wall: true, phone: true }, id: "room-plan", seconds: 120 };
  };
  return { get, post, calls, bodies };
}

async function connect(api: ReturnType<typeof fakeApi>, canvas: CanvasTools, folder?: string) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(api.get, api.post, true, api.get, async () => ({}), false, false, false, false, undefined, false, canvas, folder).connect(serverSide);
  await client.start();
  let nextId = 1;
  const request = (method: string, params: Record<string, unknown> = {}) => {
    const id = nextId++;
    return new Promise<Reply>((resolve) => {
      waiting.set(id, resolve);
      void client.send({ jsonrpc: "2.0", id, method, params });
    });
  };
  await request("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return { listTools: async () => (await request("tools/list")).result?.tools ?? [], show: (args: Record<string, unknown>) => request("tools/call", { name: "show_on_wall", arguments: args }) };
}

async function dropFolder(): Promise<{ root: string; folder: string }> {
  const root = await mkdtemp(join(tmpdir(), "wall-images-test-"));
  const folder = join(root, "wall-images");
  await mkdir(folder);
  await writeFile(join(folder, "room-plan.png"), png);
  await writeFile(join(folder, "back-of-box.jpg"), jpeg);
  return { root, folder };
}

function envelope(parts: unknown[], beside?: unknown[]): Record<string, unknown> {
  return { version: 1, kind: "card", id: "room-plan", title: "Room plan", from: "claude-code", showOn: ["wall", "phone"], seconds: 120, private: false, body: { parts, ...(beside === undefined ? {} : { beside }) } };
}

function image(fields: Record<string, unknown> = { file: "room-plan.png" }): Record<string, unknown> {
  return { type: "image", mime: "image/png", alt: "A made-up floor plan", caption: "Room plan", ...fields };
}

test("MCP_PICTURES is off unless on, needs MCP_CANVAS=on, is never Jarvis's, and anything else stops start-up", () => {
  const token = "test-token";
  assert.ok(!("pictures" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on" })), "left out, the config is as it was");
  assert.ok(!("pictures" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on", MCP_PICTURES: "off" })));
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on", MCP_PICTURES: "on" }).pictures, true);
  for (const canvas of ["off", "jarvis"]) assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: canvas, MCP_PICTURES: "on" }), { message: "MCP_PICTURES on needs MCP_CANVAS=on: Jarvis's copy never reads pictures" }, canvas);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on", MCP_PICTURES: value }), { message: "MCP_PICTURES must be on or off" }, value);
  assert.equal(pictureFolder, "/wall-images");
});

test("with pictures on, show_on_wall reads the named file from the drop folder only, fills in data and mime, and sends a copy, leaving what it was given alone", async () => {
  const { folder } = await dropFolder();
  const api = fakeApi();
  const { show } = await connect(api, "on", folder);
  const given = envelope([image()], [{ type: "image", alt: "A made-up floor plan", caption: "Room plan", file: "back-of-box.jpg" }]);
  const before = JSON.stringify(given);
  const reply = await show(given);
  assert.equal(reply.result?.isError, undefined);
  assert.deepEqual(api.calls, ["POST /canvas"]);
  const sent = api.bodies[0] as { body: { parts: Record<string, unknown>[]; beside: Record<string, unknown>[] } };
  assert.deepEqual(sent.body.parts[0], { type: "image", mime: "image/png", alt: "A made-up floor plan", caption: "Room plan", data: png.toString("base64") });
  assert.deepEqual(sent.body.beside[0], { type: "image", mime: "image/jpeg", alt: "A made-up floor plan", caption: "Room plan", data: jpeg.toString("base64") }, "left out, the mime comes from the bytes");
  assert.equal(JSON.stringify(given), before, "the input is untouched");
  const text = reply.result?.content[0]?.text ?? "";
  assert.ok(!text.includes(png.toString("base64").slice(0, 12)) && !text.includes("data"), "the reply never echoes data");
  const steps = envelope([{ type: "steps", steps: [{ heading: "One", text: "First", image: { alt: "The back", caption: "Back", file: "back-of-box.jpg" } }, { heading: "Two", text: "Second" }] }]);
  await show(steps);
  assert.deepEqual((api.bodies[1] as { body: { parts: { steps: Record<string, unknown>[] }[] } }).body.parts[0]?.steps[0]?.image, { alt: "The back", caption: "Back", mime: "image/jpeg", data: jpeg.toString("base64") }, "a step's picture, with mime filled in when left out");
  const plain = envelope([{ type: "text", text: "No pictures" }]);
  await show(plain);
  assert.deepEqual(api.bodies[2], plain, "a card with no file goes as it was");
});

test("the name must be a bare name: no path, no other extension, no capitals, nothing outside the folder", async () => {
  const { root, folder } = await dropFolder();
  await writeFile(join(root, "outside.png"), png);
  const api = fakeApi();
  const { show } = await connect(api, "on", folder);
  for (const file of ["../outside.png", "/etc/passwd", "a/room-plan.png", "Room-Plan.png", "room-plan.gif", "room-plan.svg", "room_plan.png", ".png", "room-plan.png.png", `${"a".repeat(41)}.png`, "room-plan", 5, null, ["room-plan.png"]]) {
    const reply = await show(envelope([image({ file })]));
    assert.equal(reply.result?.isError, true, String(file));
    assert.equal(reply.result?.content[0]?.text, `parts[0]: ${badNameWords}`, String(file));
  }
  for (const file of ["room-plan.png", "a.jpg", "b-2.jpeg", `${"a".repeat(40)}.png`]) assert.ok(pictureName.test(file), file);
  assert.deepEqual(api.calls, []);
});

test("a link is refused, even to a picture in the folder, and so is a folder, a missing file and one too big, before anything is read or sent", async () => {
  const { root, folder } = await dropFolder();
  await writeFile(join(root, "outside.png"), png);
  await symlink(join(root, "outside.png"), join(folder, "linked.png"));
  await symlink(join(folder, "room-plan.png"), join(folder, "inside.png"));
  await mkdir(join(folder, "a-folder.png"));
  await writeFile(join(folder, "too-big.png"), png);
  await truncate(join(folder, "too-big.png"), mostPictureBytes + 1);
  await writeFile(join(folder, "just-fits.png"), png);
  await truncate(join(folder, "just-fits.png"), mostPictureBytes);
  const api = fakeApi();
  const { show } = await connect(api, "on", folder);
  const refusal = async (file: string) => {
    const reply = await show(envelope([image({ file })]));
    assert.equal(reply.result?.isError, true, file);
    return reply.result?.content[0]?.text ?? "";
  };
  assert.match(await refusal("linked.png"), /is a link, and links are never followed/);
  assert.match(await refusal("inside.png"), /is a link, and links are never followed/);
  assert.match(await refusal("a-folder.png"), /isn't a plain file/);
  assert.match(await refusal("missing.png"), /there's no missing\.png in wall-images\//);
  assert.equal(await refusal("too-big.png"), `parts[0]: too-big.png is ${mostPictureBytes + 1} bytes; a picture is at most ${mostPictureBytes}, so say it's too big and send nothing`);
  assert.equal(api.calls.length, 0);
  await assert.rejects(readAll(join(folder, "inside.png")), { code: "ELOOP" }, "even if a file turns into a link after the check, opening it never follows the link");
  assert.equal(await readAll(join(folder, "too-big.png")), `is ${mostPictureBytes + 1} bytes; a picture is at most ${mostPictureBytes}`, "and the size is checked again on the open file");
  assert.equal(await readAll(join(folder, "a-folder.png")), "isn't a plain file", "and that it's a plain file");
  const fits = await show(envelope([image({ file: "just-fits.png" })]));
  assert.equal(fits.result?.isError, undefined, "exactly the limit is read");
  assert.equal(api.calls.length, 1);
});

test("the type comes from the first bytes: a non-picture is refused, and so is a mime that disagrees; file and data together are refused, and more than two files", async () => {
  const { folder } = await dropFolder();
  await writeFile(join(folder, "drawing.png"), Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"));
  await writeFile(join(folder, "animated.png"), Buffer.from("GIF89a made-up"));
  await writeFile(join(folder, "photo.png"), jpeg);
  const api = fakeApi();
  const { show } = await connect(api, "on", folder);
  for (const file of ["drawing.png", "animated.png"]) assert.equal((await show(envelope([image({ file })]))).result?.content[0]?.text, `parts[0]: ${file} isn't a PNG or JPEG by its first bytes: only those two go on a card, never an SVG`, file);
  assert.equal((await show(envelope([image({ file: "photo.png" })]))).result?.content[0]?.text, "parts[0]: photo.png is a JPEG, but mime says something else: set mime to image/jpeg or leave it out");
  assert.equal((await show(envelope([image({ file: "room-plan.png", mime: "image/svg+xml" })]))).result?.content[0]?.text, "parts[0]: room-plan.png is a PNG, but mime says something else: set mime to image/png or leave it out");
  assert.equal((await show(envelope([image({ file: "room-plan.png", data: "AAAA" })]))).result?.content[0]?.text, `parts[0]: ${bothWords}`);
  assert.equal((await show(envelope([image(), image()], [image()]))).result?.content[0]?.text, "A card has at most 2 pictures, and this one names 3 files");
  assert.deepEqual(api.calls, []);
  assert.equal(sniffed(png), "image/png");
  assert.equal(sniffed(jpeg), "image/jpeg");
  assert.equal(sniffed(Buffer.from([0xff, 0xd8])), null);
});

test("with pictures off, or for Jarvis, a file is refused in words and no folder is touched; with no folder there it says how to make one", async () => {
  const { root, folder } = await dropFolder();
  for (const [canvas, words, given] of [["on", picturesOffWords, undefined], ["jarvis", jarvisPicturesWords, folder]] as const) {
    const api = fakeApi();
    const { show } = await connect(api, canvas, given);
    const reply = await show(envelope([image()]));
    assert.deepEqual([reply.result?.isError, reply.result?.content[0]?.text], [true, words], canvas);
    assert.deepEqual(api.calls, []);
  }
  assert.deepEqual(await withPictures(envelope([image()]), null), { refused: picturesOffWords });
  assert.deepEqual(await withPictures(envelope([image()]), join(root, "nowhere")), { refused: noFolderWords });
  await writeFile(join(root, "a-file"), "x");
  assert.deepEqual(await withPictures(envelope([image()]), join(root, "a-file")), { refused: noFolderWords });
});

test("with pictures on the tool list is the same and only show_on_wall's words change; Jarvis's are never about pictures", async () => {
  const { folder } = await dropFolder();
  const off = await (await connect(fakeApi(), "on")).listTools();
  const on = await (await connect(fakeApi(), "on", folder)).listTools();
  assert.deepEqual(on.map((tool) => tool.name), off.map((tool) => tool.name));
  for (const [index, tool] of on.entries()) if (tool.name !== "show_on_wall") assert.equal(tool.description, off[index]?.description, tool.name);
  assert.equal(off.find((tool) => tool.name === "show_on_wall")?.description, canvasTools.show.description);
  const words = on.find((tool) => tool.name === "show_on_wall")?.description ?? "";
  assert.equal(words, showDescription(true));
  assert.ok(words.includes(pictureWords) && words.includes("a page (not switched on yet)") && !words.includes("a page or a picture"));
  for (const phrase of [/wall-images\//, /never write base64/i, /PNG or JPEG/, /never SVG/, /1,500,000 bytes/, /link/, /hidden details/]) assert.match(words, phrase);
  assert.equal(mostPictureBytes, 1_500_000, "the words and the check say the same limit");
  const jarvis = await (await connect(fakeApi(), "jarvis", folder)).listTools();
  assert.equal(jarvis.find((tool) => tool.name === "show_on_wall")?.description, jarvisCanvasTools.show);
});

test("a pipe named like a picture is refused straight away, never waited on", { timeout: 5_000 }, async () => {
  const { folder } = await dropFolder();
  execFileSync("mkfifo", [join(folder, "pipe.png")]);
  const api = fakeApi();
  const { show } = await connect(api, "on", folder);
  assert.match((await show(envelope([image({ file: "pipe.png" })]))).result?.content[0]?.text ?? "", /isn't a plain file/);
  assert.equal(await readAll(join(folder, "pipe.png")), "isn't a plain file", "opening it doesn't wait for a writer either");
  assert.deepEqual(api.calls, []);
});
