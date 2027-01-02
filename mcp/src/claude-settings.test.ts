import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { buildServer, pageTool, type ServerOptions } from "./tools.js";

type Reply = { id: number; result?: { tools?: Array<{ name: string }>; content?: Array<{ type: string; text: string }>; isError?: boolean }; error?: { message: string } };

const everySwitch: ServerOptions = { places: true, canvas: "on", pictureFolder: "/wall-images", pages: true, hearingFolder: "/hearing" };
const allowedActions = ["show_on_wall", "save_research_report", "look_for_deals"];
const askedReads = ["search_youtube", "search_models"];
const promptingReads = ["get_mail", "get_deliveries", "get_places", "get_day_map", "get_recap", "get_wrapped", "get_forecast_here", "get_house_sounds", "get_screens", "get_house_map", "get_room_twin", "get_friends_online", "get_city_growth", "get_tram_radar", "get_lists", "get_print_list", "get_five_a_side", "get_printer", "get_prints", "get_design", "get_circuit", "get_pc_build", "get_studio_design", "get_lights", "get_wake_light", "get_scenes", "get_door", "get_sensors", "get_filament", "get_workshop_log", "get_making", "get_robot", "get_robot_run", "get_flights"];

const permissions = (JSON.parse(readFileSync(new URL("../../.claude/settings.json", import.meta.url), "utf8")) as { permissions: { ask: string[]; allow: string[] } }).permissions;
const listed = (name: string) => [permissions.allow.filter((one) => one === `mcp__hub__${name}`).length, permissions.ask.filter((one) => one === `mcp__hub__${name}`).length];

async function served(actions: boolean) {
  const calls: string[] = [];
  const get: ApiGet = async (path) => {
    calls.push(`GET ${path}`);
    return { ok: true };
  };
  const post: ApiPost = async (path) => {
    calls.push(`POST ${path}`);
    return { ok: true };
  };
  const remove: ApiDelete = async (path) => {
    calls.push(`DELETE ${path}`);
    return { ok: true };
  };
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, post, actions, get, remove, everySwitch).connect(serverSide);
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
  const names = ((await request("tools/list")).result?.tools ?? []).map((tool) => tool.name);
  return { names, calls, call: (name: string, args: Record<string, unknown> = {}) => request("tools/call", { name, arguments: args }) };
}

test("every action tool, one that's there with MCP_ACTIONS on and gone with it off, is in .claude/settings.json's ask list once and never in allow, unless it's named here as allowed ahead on purpose", async () => {
  const on = await served(true);
  const off = await served(false);
  assert.deepEqual(off.names.filter((name) => !on.names.includes(name)), [], "read-only adds no tool");
  const actions = on.names.filter((name) => !off.names.includes(name));
  assert.ok(actions.length >= 48, `${actions.length} action tools found`);
  for (const name of ["update_container", "save_room_layout", "party_skip_vote", "party_playing", "show_on_map", "clear_map", "run_chore", "send_to_phone", "spotify_play", "show_on_wall", pageTool.name]) assert.ok(actions.includes(name), `${name} is an action`);
  for (const name of actions) {
    if (allowedActions.includes(name)) assert.deepEqual(listed(name), [1, 0], `${name} is allowed ahead on purpose`);
    else assert.deepEqual(listed(name), [0, 1], `${name} changes something, so Claude Code must ask every time: put it in ask, or name it in allowedActions here on purpose`);
  }
  assert.deepEqual(allowedActions.filter((name) => !actions.includes(name)), [], "and the list here names only action tools");
});

test("every read-only tool is allowed ahead, or named here as one that asks or one left to Claude Code's own prompt on purpose", async () => {
  const off = await served(false);
  assert.ok(off.names.length > 100, `${off.names.length} read-only tools found`);
  for (const name of off.names) {
    if (askedReads.includes(name)) assert.deepEqual(listed(name), [0, 1], `${name} asks on purpose`);
    else if (promptingReads.includes(name)) assert.deepEqual(listed(name), [0, 0], `${name} is in neither list on purpose, so Claude Code's own prompt asks`);
    else assert.deepEqual(listed(name), [1, 0], `${name} is a read tool in neither list by oversight: allow it ahead, or name it in askedReads or promptingReads here`);
  }
  assert.deepEqual([...askedReads, ...promptingReads].filter((name) => !off.names.includes(name)), [], "and the lists here name only read-only tools");
});

test("read-only, with everything host/hub-mcp.sh can switch on, offers nothing that sends, sets or shows: no show_on_wall or show_page_on_wall, get_wall_answers stays, and the two posts left only search", async () => {
  const off = await served(false);
  assert.deepEqual(off.names.filter((name) => !/^(get|search|lookup|explain)_[a-z_]+$/.test(name)), [], "every read-only tool is named as a read");
  assert.deepEqual(["show_on_wall", pageTool.name, "get_wall_answers"].map((name) => off.names.includes(name)), [false, false, true]);
  for (const [name, args] of [["show_on_wall", { version: 1 }], [pageTool.name, { version: 1, kind: "page" }]] as const) {
    const reply = await off.call(name, args);
    assert.ok(reply.error !== undefined || reply.result?.isError === true, `${name} isn't there to call`);
  }
  assert.deepEqual(off.calls, [], "and nothing was sent");
  await off.call("search_media", { query: "alpha" });
  await off.call("get_lab_notebook", { query: "alpha" });
  assert.deepEqual(off.calls, ["POST /media/search", "POST /notebook/search"]);
  const on = await served(true);
  assert.equal((await on.call("show_on_wall", { version: 1 })).result?.isError, undefined);
  assert.deepEqual(on.calls, ["POST /canvas"], "with the actions it's there as before");
});
