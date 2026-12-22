import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { howGroups } from "../wall/how.js";
import { forPhoneOrJarvis, sentCodes } from "./control-routes.js";
import { needsDeveloper } from "./mode.js";
import { printerFromPhone, printerGuest, printerLocked } from "./routes.js";
import { liveRig, rigEnv, worked, type PrinterRig } from "./test-rig.js";
import type { StandInMode } from "./stand-in.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const repo = new URL("../../../../", import.meta.url);
const source = (path: string) => readFile(new URL(path, repo), "utf8");

async function hubWith(mode: StandInMode, lockdown?: Lockdown) {
  const rig = await liveRig(mode, { dir: await mkdtemp(join(tmpdir(), "voice-app-")) });
  const config = readConfig({ ...fewest, ...rigEnv, ...(lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, ...(lockdown === undefined ? {} : { lockdown }) });
  return { app, rig };
}

function listed(text: string, name: string): string[] {
  const found = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(text)?.[1];
  assert.ok(found !== undefined, name);
  return [...found.matchAll(/"([a-z_]+)"/g)].map((one) => one[1]);
}

const starting = /start_print|resume|print_speed|printer_speed|print_file|send_print|upload_print|project_file|camera/;

test("Jarvis's and Claude Code's printer tools are two reads, pause, stop and the light: none starts or resumes a print, changes its speed, sends a file or sees the camera", async () => {
  const his = await source("jarvis/src/printer-tools.ts");
  const mcp = await source("mcp/src/printer-tools.ts");
  const hubTools = await source("jarvis/src/hub-tools.ts");
  const journal = await source("jarvis/src/journal.ts");
  const names = [...listed(his, "printerReadTools"), ...listed(his, "printerYesTools"), ...listed(his, "printerNoYesTools")];
  assert.deepEqual(names, ["get_printer", "get_prints", "pause_print", "stop_print", "set_printer_light"]);
  assert.deepEqual([...listed(mcp, "printerReadTools"), ...listed(mcp, "printerActionTools")], names, "the MCP server offers exactly his list");
  for (const name of names) assert.doesNotMatch(name, starting, name);
  for (const text of [his, mcp]) assert.doesNotMatch(text.replace(/No tool starts or resumes a print or changes its speed/g, ""), /\/printer\/(start|resume|speed|files|camera|trust)/);
  assert.deepEqual([...mcp.matchAll(/(get|post)\("(\/printer[^"]*)"/g)].map((one) => `${one[1]} ${one[2]}`), ["get /printer", "get /printer/prints", "post /printer/pause", "post /printer/stop", "post /printer/light"]);
  assert.match(hubTools, /export const hubActionTools = \[[^\n]*\.\.\.printerYesTools\];/, "pause and stop are with the tools that need his yes");
  assert.match(hubTools, /export const hubNoYesTools = \[[^\n]*\.\.\.printerNoYesTools,/);
  assert.doesNotMatch(/export const hubNoYesTools = \[[^\n]*/.exec(hubTools)?.[0] ?? "", /printerYesTools|pause_print|stop_print/);
  assert.match(/export const oneWayTools = \[[^\n]*/.exec(journal)?.[0] ?? "", /"pause_print", "stop_print"\];$/);
  const group = howGroups.find((one) => one.id === "house");
  for (const name of names) assert.ok(group?.tools.includes(name), name);
  for (const one of howGroups) for (const tool of one.tools) assert.doesNotMatch(tool, starting, tool);
});

test("with the hub's token or Jarvis's, no route starts or resumes a print, changes its speed, takes a file or shows the camera, even in Developer Mode with a file ready; pause, stop and the light are all they reach", async () => {
  const { app, rig } = await hubWith("developer");
  const routes: { method: string; url: string }[] = [];
  for (const file of ["api/src/modules/printer/routes.ts", "api/src/modules/printer/control-routes.ts", "api/src/modules/printer/lapse-routes.ts", "api/src/modules/printer/power-routes.ts", "api/src/modules/printer/upkeep-routes.ts"]) {
    const text = await source(file);
    for (const found of text.matchAll(/\bapp\.(get|post|delete|put|patch)(?:<[^(]*>)?\(\s*"([^"]*)"/g)) routes.push({ method: found[1].toUpperCase(), url: `/printer${found[2] === "/" ? "" : found[2]}` });
    assert.equal([...text.matchAll(/\bapp\.(?:get|post|delete|put|patch|route|all)\b/g)].length, [...text.matchAll(/\bapp\.(get|post|delete|put|patch)(?:<[^(]*>)?\(\s*"([^"]*)"/g)].length, `${file}: every route is one this test can read`);
    for (const found of text.matchAll(/uploadRoute\(app, \{\s*url: "([^"]*)"/g)) routes.push({ method: "POST", url: `/printer${found[1]}` });
  }
  assert.ok(routes.some((one) => one.method === "POST" && one.url === "/printer/start") && routes.some((one) => one.url === "/printer/camera") && routes.some((one) => one.method === "POST" && one.url === "/printer/files") && routes.length >= 17, JSON.stringify(routes));
  rig.standIn.startPrint("hook", "finish", 30);
  for (let steps = 0; steps < 7; steps++) {
    rig.standIn.step();
    await rig.tick(1000);
  }
  const allowed = new Set(["GET /printer", "GET /printer/plate", "GET /printer/prints", "GET /printer/news", "GET /printer/files", "GET /printer/files/:id/plates/:plate", "GET /printer/upkeep", "GET /printer/timing", "POST /printer/light", "POST /printer/pause", "POST /printer/stop"]);
  for (const headers of [hub, jarvis]) {
    for (const { method, url } of routes) {
      const path = url.replace(":id", "0123456789ab").replace(":plate", "1");
      const reply = await worked(rig, app.inject({ method: method as "GET", url: path, headers: { ...headers, ...(method === "GET" || method === "DELETE" ? {} : { "content-type": url === "/printer/files" ? "application/octet-stream" : "application/json" }) }, ...(method === "GET" || method === "DELETE" ? {} : { payload: url === "/printer/files" ? Buffer.from("x") : JSON.stringify(url.endsWith("/light") ? { on: true } : {}) }) }));
      if (allowed.has(`${method} ${url}`)) assert.notEqual(reply.statusCode, 403, `${method} ${url}`);
      else assert.equal(reply.statusCode, 403, `${method} ${url} answered ${reply.statusCode}`);
    }
  }
  const sent = rig.standIn.seen().commands.filter((command) => command !== "pushall" && command !== "get_version");
  assert.ok(sent.includes("pause") && sent.includes("stop") && sent.includes("ledctrl"));
  for (const command of sent) assert.ok(["ledctrl", "pause", "stop"].includes(command), command);
  assert.deepEqual(rig.ftps.calls, [], "nothing was sent to the printer's file service");
  assert.equal((await app.inject({ method: "POST", url: "/printer/pause", headers: wall, payload: {} })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "POST", url: "/printer/resume", headers: jarvis, payload: {} })).json(), printerFromPhone);
  assert.ok(forPhoneOrJarvis.error.length > 0);
  await app.close();
});

test("by voice: the light works in cloud mode, pause and stop are refused there in the printer's own plain words, a guest changes nothing and a lockdown stops it all", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, rig } = await hubWith("cloud", lockdown);
  const post = (url: string, payload: object, headers = jarvis) => worked(rig, app.inject({ method: "POST", url, headers, payload }));
  rig.standIn.startPrint("hook", "finish", 30);
  for (let steps = 0; steps < 7; steps++) {
    rig.standIn.step();
    await rig.tick(1000);
  }
  const light = await post("/printer/light", { on: false });
  assert.deepEqual([light.statusCode, light.json().sent], [200, true]);
  for (const url of ["/printer/pause", "/printer/stop"]) {
    const refused = await post(url, {});
    assert.deepEqual([refused.statusCode, refused.json().why, refused.json().error], [sentCodes.refused, "refused", needsDeveloper], url);
  }
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "printing", "the print carried on");
  const before = rig.standIn.seen().commands.length;
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  for (const [url, payload] of [["/printer/light", { on: true }], ["/printer/pause", {}], ["/printer/stop", {}]] as const) for (const headers of [hub, jarvis]) assert.deepEqual([(await post(url, payload, headers)).statusCode, (await post(url, payload, headers)).json()], [409, printerGuest], url);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).json().mode, "normal");
  state.locked = true;
  for (const [url, payload] of [["/printer/light", { on: true }], ["/printer/pause", {}], ["/printer/stop", {}]] as const) for (const headers of [hub, jarvis]) assert.deepEqual([(await post(url, payload, headers)).statusCode, (await post(url, payload, headers)).json()], [423, printerLocked], url);
  assert.equal((await app.inject({ url: "/printer", headers: jarvis })).statusCode, 423);
  assert.equal(rig.standIn.seen().commands.length, before, "nothing reached the printer from a guest or while locked");
  await app.close();
});
