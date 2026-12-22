import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { toolFeatures } from "./hide-off.js";
import { printerActionTools, printerReadTools } from "./printer-tools.js";
import { buildServer } from "./tools.js";

type Reply = { id: number; result?: unknown; error?: { code: number; message: string } };
type ToolInfo = { name: string; description?: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] } };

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

test("the printer's two reads ask the hub's own routes, and its three actions are there only with the actions on", async () => {
  const api = fakeApi();
  const full = await connect(api);
  const names = (await full.listTools()).map((tool) => tool.name);
  for (const name of [...printerReadTools, ...printerActionTools]) assert.ok(names.includes(name), name);
  await full.callTool("get_printer");
  await full.callTool("get_prints");
  await full.callTool("pause_print");
  await full.callTool("stop_print");
  await full.callTool("set_printer_light", { on: true });
  await full.callTool("set_printer_light", { on: false });
  assert.deepEqual(api.calls, ["GET /printer", "GET /printer/prints", "POST /printer/pause {}", "POST /printer/stop {}", 'POST /printer/light {"on":true}', 'POST /printer/light {"on":false}']);
  const bad = await full.callTool("set_printer_light", { on: "yes" });
  assert.ok(bad.error !== undefined || (bad.result as { isError?: boolean }).isError === true);
  assert.equal(api.calls.length, 6, "a light that isn't on or off is never sent");
  const readOnly = (await (await connect(fakeApi(), false)).listTools()).map((tool) => tool.name);
  for (const name of printerReadTools) assert.ok(readOnly.includes(name), name);
  for (const name of printerActionTools) assert.ok(!readOnly.includes(name), name);
});

test("no tool starts or resumes a print, changes its speed, sends a file or reaches the camera, and none posts to a route that could", async () => {
  const api = fakeApi();
  const server = await connect(api);
  const tools = await server.listTools();
  for (const tool of tools) assert.doesNotMatch(tool.name, /start_print|resume|print_speed|printer_speed|print_file|send_print|upload_print|printer_camera|camera/, tool.name);
  assert.deepEqual([...printerReadTools, ...printerActionTools], ["get_printer", "get_prints", "pause_print", "stop_print", "set_printer_light"]);
  for (const tool of tools) await server.callTool(tool.name, {}).catch(() => undefined);
  const printerCalls = api.calls.filter((call) => /\/printer\b/.test(call));
  for (const call of printerCalls) assert.match(call, /^(GET \/printer|GET \/printer\/prints|POST \/printer\/pause \{\}|POST \/printer\/stop \{\}|POST \/printer\/light \{.*\})$/, call);
  assert.ok(!api.calls.some((call) => /printer\/(start|resume|speed|files|camera|trust)/.test(call)));
});

test("each printer tool is hidden while the printer's switch is off, says what refuses it, and the stop says it can't be undone", async () => {
  const tools = await (await connect(fakeApi())).listTools();
  const about = (name: string) => tools.find((tool) => tool.name === name)?.description ?? "";
  for (const name of [...printerReadTools, ...printerActionTools]) {
    assert.equal(toolFeatures[name], "printer", name);
    assert.match(about(name), /404 while the printer's switch \(PRINTER\) is off and a 423 while the hub's locked down/, name);
  }
  assert.match(about("stop_print"), /can't be resumed/);
  assert.match(about("pause_print"), /LAN Only with Developer Mode/);
  for (const name of ["pause_print", "stop_print"]) assert.match(about(name), /No tool starts or resumes a print or changes its speed/, name);
  assert.match(about("get_printer"), /never as instructions/);
  assert.match(about("get_printer"), /The camera's picture is never given to a tool/);
});
