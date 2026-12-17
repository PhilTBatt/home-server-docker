import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { reportTool } from "./report-tool.js";
import { buildServer, cardToolWords, hubAnswer, lockedToolWhy, pageTool, pageToolWords, pageWords, sendToWall, type CanvasTools, type LockdownCheck } from "./tools.js";

type Listed = { name: string; description?: string; inputSchema?: { properties?: Record<string, { description?: string }>; additionalProperties?: unknown } };
type Reply = { id: number; result?: { content?: Array<{ type: string; text: string }>; isError?: boolean; tools?: Listed[] } };

const hubSaid = { shown: { wall: true, phone: false }, id: "how-a-capacitor-fills", seconds: 300, draft: { days: 7 } };
const page = { version: 1, kind: "page", id: "how-a-capacitor-fills", title: "How a capacitor fills", from: "claude-code", showOn: ["wall"], seconds: 300, private: false, body: { type: "toy", summary: "Drag the resistor and watch it fill.", messages: ["done"], html: "<!doctype html>".padEnd(120, " ") } };
const card = { version: 1, kind: "card", id: "shopping-list", title: "Shopping list", from: "claude-code", showOn: ["wall", "phone"], seconds: 120, private: false, body: { parts: [{ type: "list", items: ["Milk", "Bread"] }] } };

function fakeApi(post?: ApiPost) {
  const calls: string[] = [];
  const get: ApiGet = async (path) => (calls.push(`GET ${path}`), { ok: true });
  const sending: ApiPost = async (path, body) => (calls.push(`POST ${path} ${JSON.stringify(body)}`), post === undefined ? hubSaid : post(path, body));
  return { get, post: sending, calls };
}

async function connect(api: ReturnType<typeof fakeApi>, options: { canvas?: CanvasTools; pages?: boolean; actions?: boolean; lockdown?: LockdownCheck; folder?: string } = {}) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(api.get, api.post, options.actions ?? true, api.get, async () => ({}), { lockdown: options.lockdown, canvas: options.canvas ?? "on", pictureFolder: options.folder, pages: options.pages ?? true }).connect(serverSide);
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
  return { list: async () => (await request("tools/list")).result?.tools ?? [], call: async (name: string, args: Record<string, unknown>) => (await request("tools/call", { name, arguments: args })).result };
}

test("show_page_on_wall is offered only with pages on, MCP_CANVAS=on and the actions, straight after show_on_wall, never read-only and never to Jarvis's copy", async () => {
  for (const actions of [false, true]) {
    const off = (await (await connect(fakeApi(), { actions, pages: false })).list()).map((tool) => tool.name);
    const on = (await (await connect(fakeApi(), { actions })).list()).map((tool) => tool.name);
    assert.ok(!off.includes(pageTool.name), `off, with actions ${actions}`);
    assert.deepEqual(on.filter((name) => name !== pageTool.name && name !== reportTool.name), off, "nothing else changes but the research report's tool");
    if (actions) assert.deepEqual(on.slice(on.indexOf("show_on_wall"), on.indexOf("show_on_wall") + 3), ["show_on_wall", pageTool.name, "get_wall_answers"]);
    else assert.deepEqual([on.includes(pageTool.name), on.includes("show_on_wall"), on.includes("get_wall_answers")], [false, false, true], "read-only sends nothing to the wall, and still reads what was tapped");
    for (const pages of [false, true]) assert.ok(!(await (await connect(fakeApi(), { actions, pages, canvas: "jarvis" })).list()).some((tool) => tool.name === pageTool.name), `Jarvis's copy, pages ${pages}`);
    assert.ok(!(await (await connect(fakeApi(), { actions, canvas: "off" })).list()).some((tool) => tool.name === pageTool.name || tool.name === "show_on_wall"), "nor without MCP_CANVAS");
  }
});

test("show_page_on_wall sends the page to POST /canvas exactly as given and gives back the hub's answer, the same way show_on_wall does a card", async () => {
  const api = fakeApi();
  const server = await connect(api);
  const odd = { ...page, seconds: "300", extra: { kept: true } };
  const sent = await server.call(pageTool.name, odd);
  const shown = await server.call("show_on_wall", card);
  assert.deepEqual(api.calls, [`POST /canvas ${JSON.stringify(odd)}`, `POST /canvas ${JSON.stringify(card)}`], "odd fields and wrong types too: the hub checks them");
  assert.deepEqual(sent, hubAnswer(hubSaid));
  assert.deepEqual(shown, sent, "both read the hub's answer with the same function");
  assert.deepEqual(JSON.parse(sent?.content?.[0]?.text ?? ""), hubSaid);
});

test("the two tools share one posting function and one reader of the hub's answer", async () => {
  const posted: unknown[] = [];
  const post: ApiPost = async (path, body) => (posted.push([path, body]), hubSaid);
  assert.deepEqual(await sendToWall(post, page), { content: [{ type: "text", text: JSON.stringify(hubSaid) }] });
  assert.deepEqual(posted, [["/canvas", page]]);
  assert.deepEqual(hubAnswer({ a: 1 }), { content: [{ type: "text", text: "{\"a\":1}" }] });
  const source = readFileSync(new URL("../src/tools.ts", import.meta.url), "utf8");
  assert.equal(source.match(/post\("\/canvas"/g)?.length, 1, "only sendToWall posts to /canvas");
  assert.equal(source.match(/sendToWall\(post, /g)?.length, 2, "show_on_wall and show_page_on_wall both send through it");
});

test("show_page_on_wall refuses anything but kind page before the hub is asked, in words that send a card to show_on_wall", async () => {
  const api = fakeApi();
  const server = await connect(api);
  const { kind: _kind, ...noKind } = page;
  for (const wrong of [card, noKind, { ...page, kind: "Page" }, { ...page, kind: ["page"] }, {}]) {
    const reply = await server.call(pageTool.name, wrong);
    assert.deepEqual([reply?.isError, reply?.content?.[0]?.text], [true, cardToolWords], JSON.stringify(wrong).slice(0, 60));
  }
  assert.deepEqual(api.calls, []);
  for (const words of [/show_on_wall/, /pages only/, /kind page/]) assert.match(cardToolWords, words);
});

test("show_on_wall refuses a page with words that name show_page_on_wall, pages on or off, pictures on or off, before it looks for a picture, and a wrong pick is put right in one step", async () => {
  const pictured = { ...page, body: { ...page.body, parts: [{ type: "image", file: "a.png", alt: "A capacitor" }] } };
  for (const pages of [false, true]) {
    for (const folder of [undefined, "/no-such-folder/wall-images"]) {
      const api = fakeApi();
      const reply = await (await connect(api, { pages, folder })).call("show_on_wall", pictured);
      assert.deepEqual([reply?.isError, reply?.content?.[0]?.text], [true, pageToolWords], `a page naming a picture file, pages ${pages}, pictures ${folder === undefined ? "off" : "on"}`);
      assert.deepEqual(api.calls, []);
    }
    const api = fakeApi();
    const server = await connect(api, { pages });
    const refused = await server.call("show_on_wall", page);
    assert.deepEqual([refused?.isError, refused?.content?.[0]?.text], [true, pageToolWords]);
    assert.deepEqual(api.calls, [], "nothing reached the hub");
    if (pages) {
      await server.call(pageTool.name, page);
      assert.deepEqual(api.calls, [`POST /canvas ${JSON.stringify(page)}`], "the same envelope, sent with the tool the words named, goes");
    }
  }
  for (const words of [/show_page_on_wall/, /sends cards only/, /unchanged/, /asks Phil/, /offer a card/]) assert.match(pageToolWords, words);
});

test("the hub's refusal comes back in its own words, as when its pages are switched off", async () => {
  const off: ApiPost = async () => {
    throw new Error("The API replied 400 to /canvas: Pages aren't switched on on this hub: send kind card, a card built from parts");
  };
  const reply = await (await connect(fakeApi(off))).call(pageTool.name, page);
  assert.equal(reply?.isError, true);
  assert.match(reply?.content?.[0]?.text ?? "", /Pages aren't switched on on this hub/);
});

test("while locked, show_page_on_wall is refused too, before the hub is asked", async () => {
  const api = fakeApi();
  const reply = await (await connect(api, { lockdown: async () => "locked" })).call(pageTool.name, page);
  assert.deepEqual([reply?.isError, reply?.content?.[0]?.text], [true, lockedToolWhy]);
  assert.deepEqual(api.calls, []);
});

test("its description says Phil is asked first, what goes on and what never to claim, and its input is show_on_wall's envelope with its own words", async () => {
  const tools = await (await connect(fakeApi())).list();
  const listed = tools.find((tool) => tool.name === pageTool.name);
  const show = tools.find((tool) => tool.name === "show_on_wall");
  assert.equal(listed?.description, pageTool.description);
  for (const words of [/Claude Code asks Phil before every call/, /if he says no, nothing was sent, so don't send it another way/, /\.claude\/skills\/wall\/pages\.md/, /kind page and from claude-code/, /unchanged/, /a card goes through show_on_wall/, /drafts for 7 days/, /Never say a page is kept/, /keep this page/, /markup that loads, links or leaves/, /page view is private in guest mode \(403\)/, /429/, /never Phil's yes/, /CANVAS_PAGES on the hub/, /MCP_CANVAS here/]) assert.match(pageTool.description, words);
  assert.match(show?.description ?? "", new RegExp(pageWords.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  for (const words of [/sends cards only/, /show_page_on_wall/, /Phil is asked before a page goes up/]) assert.match(pageWords, words);
  assert.deepEqual(Object.keys(listed?.inputSchema?.properties ?? {}), Object.keys(show?.inputSchema?.properties ?? {}), "the same fields, so there's one envelope");
  assert.deepEqual([listed?.inputSchema?.additionalProperties, show?.inputSchema?.additionalProperties], [{}, {}], "both pass odd fields to the hub, which refuses them");
  assert.equal(listed?.inputSchema?.properties?.kind?.description, "page");
  assert.equal(show?.inputSchema?.properties?.kind?.description, "card");
});

test(".claude/settings.json asks before show_page_on_wall, host/hub-post.sh and host/hub-mcp.sh and never allows them ahead, while the card tools stay allowed, and the skill says a page goes no other way", () => {
  const settings = JSON.parse(readFileSync(new URL("../../.claude/settings.json", import.meta.url), "utf8")) as { permissions: { ask: string[]; allow: string[]; deny: string[] } };
  const name = `mcp__hub__${pageTool.name}`;
  assert.equal(settings.permissions.ask.filter((one) => one === name).length, 1, "in ask, once");
  assert.ok(!settings.permissions.allow.some((one) => one.includes(pageTool.name)), "nowhere in allow");
  assert.ok(!settings.permissions.deny.some((one) => one.includes(pageTool.name)));
  assert.ok(!settings.permissions.allow.some((one) => one === "mcp__hub__*" || one === "mcp__hub"), "and no rule allows every hub tool");
  for (const tool of ["show_on_wall", "get_wall_answers"]) assert.ok(settings.permissions.allow.includes(`mcp__hub__${tool}`) && !settings.permissions.ask.includes(`mcp__hub__${tool}`), tool);
  for (const shell of ["Bash(bash host/hub-post.sh *)", "Bash(bash host/hub-mcp.sh *)"]) {
    assert.equal(settings.permissions.ask.filter((one) => one === shell).length, 1, `${shell} asks too: the shell can post a page with the hub's token, or start a second MCP server that has the page tool`);
    assert.ok(!settings.permissions.allow.some((one) => one.includes(shell.slice(5, -3))), `${shell} is nowhere in allow`);
  }
  assert.ok(!settings.permissions.allow.some((one) => one.startsWith("Bash")), "and allow holds no shell rule, so any other way of posting from the shell meets the ordinary shell prompt in Manual mode");
  assert.match(readFileSync(new URL("../../.claude/skills/wall/pages.md", import.meta.url), "utf8"), /Send a page only with that tool, never another way \(not through `show_on_wall`, `host\/hub-post\.sh`, a file or anything else\)/);
});
