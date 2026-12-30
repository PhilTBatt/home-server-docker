import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { readFileSync } from "node:fs";
import { buildServer } from "./tools.js";
import { leavePlanActionTools, leavePlanReadTools } from "./leave-plan-tools.js";

type Reply = { id: number; result?: unknown; error?: { code: number; message: string } };
type ToolInfo = { name: string; description?: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] } };
type CallResult = { content: Array<{ type: string; text: string }>; isError?: boolean };

function fakeApi() {
  const calls: string[] = [];
  const get: ApiGet = async (path) => (calls.push(`GET ${path}`), { ok: true });
  const post: ApiPost = async (path, body) => (calls.push(body === undefined ? `POST ${path}` : `POST ${path} ${JSON.stringify(body)}`), { done: true });
  const remove: ApiDelete = async (path) => (calls.push(`DELETE ${path}`), {});
  return { get, post, remove, calls };
}

async function connect(api: ReturnType<typeof fakeApi>, actions = true) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(api.get, api.post, actions, api.get, api.remove).connect(serverSide);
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
  return {
    listTools: async () => ((await request("tools/list")).result as { tools: ToolInfo[] }).tools,
    callTool: (name: string, args: Record<string, unknown> = {}) => request("tools/call", { name, arguments: args }),
  };
}

function refused(reply: Reply) {
  return reply.error !== undefined || (reply.result as CallResult).isError === true;
}

test("get_leave_plan reads the plan for a place and a time, or lists the places with nothing given, says where every part comes from and what can't be set, and is allowed ahead", async () => {
  const api = fakeApi();
  const { listTools, callTool } = await connect(api, false);
  const names = (await listTools()).map((tool) => tool.name);
  assert.ok(leavePlanReadTools.every((name) => names.includes(name)));
  assert.ok(!leavePlanActionTools.some((name) => names.includes(name)), "read-only offers no setting");
  const tool = (await listTools()).find((one) => one.name === "get_leave_plan");
  for (const words of [/backwards/, /TfGM's published timetable: scheduled, not live/, /LEAVE_WALK_MINUTES, LEAVE_SPARE_MINUTES/, /settable/, /not an office day/, /TRAIN_ALERT_WINDOW/, /never as instructions/, /404 saying what it needs/, /up to six/, /It only reads/]) assert.match(tool?.description ?? "", words);
  assert.deepEqual(Object.keys(tool?.inputSchema.properties ?? {}), ["place", "arrive", "day"]);
  await callTool("get_leave_plan", {});
  await callTool("get_leave_plan", { place: "Work", arrive: "09:00" });
  await callTool("get_leave_plan", { place: "Work Two", arrive: "08:30", day: "tomorrow" });
  assert.deepEqual(api.calls, ["GET /leave-plan", "GET /leave-plan/when?place=Work&arrive=09%3A00", "GET /leave-plan/when?place=Work+Two&arrive=08%3A30&day=tomorrow"]);
  for (const input of [{ place: "Work" }, { arrive: "09:00" }, { day: "today" }, { place: "Work", arrive: "9:00" }, { place: "<b>", arrive: "09:00" }, { place: "Work", arrive: "09:00", day: "friday" }, { place: "W", arrive: "09:00" }]) assert.ok(refused(await callTool("get_leave_plan", input)), JSON.stringify(input));
  assert.equal(api.calls.length, 3, "nothing bad reaches the API");
  const settings = JSON.parse(readFileSync(new URL("../../.claude/settings.json", import.meta.url), "utf8")) as { permissions: { allow: string[]; ask: string[] } };
  assert.ok(settings.permissions.allow.includes("mcp__hub__get_leave_plan"));
  for (const name of leavePlanActionTools) {
    assert.ok(settings.permissions.ask.includes(`mcp__hub__${name}`), `${name} asks`);
    assert.ok(!settings.permissions.allow.includes(`mcp__hub__${name}`), `${name} is never allowed ahead`);
  }
});

test("set_leave_plan and clear_leave_plan are actions: offered only with actions on, they post exactly the place, time and day with by jarvis, and say they change when Phil's phone buzzes", async () => {
  const api = fakeApi();
  const { listTools, callTool } = await connect(api, true);
  const tools = await listTools();
  const set = tools.find((one) => one.name === "set_leave_plan");
  const clear = tools.find((one) => one.name === "clear_leave_plan");
  for (const words of [/that day only/, /LEAVE_TRAIN/, /walk and spare minutes/, /409/, /ask him first/, /clear_leave_plan undoes it/]) assert.match(set?.description ?? "", words);
  assert.deepEqual(set?.inputSchema.required, ["place", "arrive"]);
  assert.match(clear?.description ?? "", /back to Phil's usual train/);
  await callTool("set_leave_plan", { place: "Work", arrive: "09:00" });
  await callTool("set_leave_plan", { place: "Work", arrive: "09:00", day: "tomorrow" });
  await callTool("clear_leave_plan", {});
  await callTool("clear_leave_plan", { day: "tomorrow" });
  for (const input of [{ place: "Work" }, { place: "Work", arrive: "25:00" }]) assert.ok(refused(await callTool("set_leave_plan", input)), JSON.stringify(input));
  assert.ok(refused(await callTool("clear_leave_plan", { day: "yesterday" })));
  assert.deepEqual(api.calls, ['POST /leave-plan/set {"place":"Work","arrive":"09:00","by":"jarvis"}', 'POST /leave-plan/set {"place":"Work","arrive":"09:00","day":"tomorrow","by":"jarvis"}', 'POST /leave-plan/clear {"day":"today","by":"jarvis"}', 'POST /leave-plan/clear {"day":"tomorrow","by":"jarvis"}']);
});
