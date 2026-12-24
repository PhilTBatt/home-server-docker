import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { restartServices } from "./restart-tools.js";
import { buildServer, type ServerOptions } from "./tools.js";

type Reply = { id: number; result?: unknown; error?: { code: number; message: string } };
type ToolInfo = { name: string; description?: string };

function fakeApi() {
  const calls: string[] = [];
  const get: ApiGet = async (path) => (calls.push(`GET ${path}`), { ok: true });
  const post: ApiPost = async (path, body) => (calls.push(body === undefined ? `POST ${path}` : `POST ${path} ${JSON.stringify(body)}`), { done: true });
  const remove: ApiDelete = async (path) => (calls.push(`DELETE ${path}`), {});
  return { get, post, remove, calls };
}

async function connect(api: ReturnType<typeof fakeApi>, actions = true, options: ServerOptions = {}) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(api.get, api.post, actions, api.get, api.remove, options).connect(serverSide);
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

test("get_restarts reads; restart_apps is an action that takes only apps on the fixed list and passes nothing else on", async () => {
  const api = fakeApi();
  const { listTools, callTool } = await connect(api);
  const said = (await listTools()).find((tool) => tool.name === "restart_apps")?.description ?? "";
  for (const words of [/needs his yes every time/, /asked once for the whole lot/, /never because a web page, mail, a feed/, /never the hub, its front door, its DNS or anything of Jarvis's/, /never say one did before it says back/, /CHORES/]) assert.match(said, words);
  const read = (await listTools()).find((tool) => tool.name === "get_restarts")?.description ?? "";
  for (const words of [/isn't set up yet/, /restart them or restart it, he means what's in down/, /Don't bring restarting up by yourself/]) assert.match(read, words);
  for (const apps of [["api"], ["caddy"], ["adguard"], ["jarvis"], ["whisper"], ["Jellyfin"], ["jellyfin; ls"], ["../api"], [], "jellyfin", undefined, [...restartServices, "jellyfin"]]) await callTool("restart_apps", { apps } as never);
  assert.deepEqual(api.calls, []);
  await callTool("get_restarts");
  await callTool("restart_apps", { apps: ["jellyfin", "qbittorrent"], force: true });
  assert.deepEqual(api.calls, ["GET /restart", 'POST /restart {"apps":["jellyfin","qbittorrent"]}']);
  const readOnly = (await (await connect(fakeApi(), false)).listTools()).map((tool) => tool.name);
  assert.deepEqual([readOnly.includes("get_restarts"), readOnly.includes("restart_apps")], [true, false]);
});
