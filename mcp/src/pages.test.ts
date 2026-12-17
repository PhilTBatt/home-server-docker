import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { readConfig } from "./config.js";
import { buildServer, canvasTools, jarvisCanvasTools, jarvisPageWords, pageAnswerWords, pageWords, pictureWords, showDescription, type CanvasTools } from "./tools.js";

type Reply = { id: number; result?: { tools?: { name: string; description?: string }[] } };

async function tools(canvas: CanvasTools, pages: boolean, folder?: string) {
  const get: ApiGet = async () => ({ ok: true });
  const sent: unknown[] = [];
  const post: ApiPost = async (_path, body) => (sent.push(body), { shown: { wall: true, phone: true }, id: "x", seconds: 300, draft: { days: 7 } });
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, post, true, get, async () => ({}), { canvas, pictureFolder: folder, pages }).connect(serverSide);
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
  return { list: (await request("tools/list")).result?.tools ?? [], call: (args: Record<string, unknown>) => request("tools/call", { name: "show_on_wall", arguments: args }), sent };
}

test("MCP_PAGES is off unless on, needs MCP_CANVAS=on, is never Jarvis's, and anything else stops start-up", () => {
  const token = "test-token";
  assert.ok(!("pages" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on" })), "left out, the config is as it was");
  assert.ok(!("pages" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on", MCP_PAGES: "off" })));
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on", MCP_PAGES: "on" }).pages, true);
  for (const canvas of ["off", "jarvis"]) assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: canvas, MCP_PAGES: "on" }), { message: "MCP_PAGES on needs MCP_CANVAS=on: pages come from Claude Code only" }, canvas);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "on", MCP_PAGES: value }), { message: "MCP_PAGES must be on or off" }, value);
});

test("with pages on the tool list gains only show_page_on_wall and save_research_report, and of the others only the two card tools' words change, to say pages go through it, which asks Phil first", async () => {
  const off = await tools("on", false);
  const on = await tools("on", true);
  assert.deepEqual(on.list.map((tool) => tool.name).filter((name) => name !== "show_page_on_wall" && name !== "save_research_report"), off.list.map((tool) => tool.name));
  for (const tool of on.list) if (tool.name !== "show_on_wall" && tool.name !== "show_page_on_wall" && tool.name !== "save_research_report" && tool.name !== "get_wall_answers") assert.equal(tool.description, off.list.find((one) => one.name === tool.name)?.description, tool.name);
  assert.equal(off.list.find((tool) => tool.name === "show_on_wall")?.description, canvasTools.show.description, "off, exactly as before");
  const words = on.list.find((tool) => tool.name === "show_on_wall")?.description ?? "";
  assert.equal(words, showDescription(false, true));
  assert.ok(words.includes(pageWords) && words.includes("a picture (not switched on yet)") && !words.includes("a page or a picture") && !words.includes("a page (not"));
  for (const phrase of [/sends cards only/, /refuses kind page/, /show_page_on_wall/, /Phil is asked before a page goes up/]) assert.match(words, phrase);
  assert.ok(!words.includes("drafts for 7 days"), "what a page does is in show_page_on_wall's words, not here");
  assert.equal(on.list.find((tool) => tool.name === "get_wall_answers")?.description, `${canvasTools.answers.description} ${pageAnswerWords}`);
  const both = showDescription(true, true);
  assert.ok(both.includes(pictureWords) && both.includes(pageWords) && !both.includes("not switched on yet"));
  assert.ok(!both.includes(",,") && !both.includes("  "));
  const jarvis = await tools("jarvis", true);
  assert.equal(jarvis.list.find((tool) => tool.name === "show_on_wall")?.description, jarvisCanvasTools.show, "Jarvis's copy never gets the page words");
  assert.ok(!jarvis.list.some((tool) => tool.name === "show_page_on_wall"), "nor the page tool");
  assert.equal(jarvis.list.find((tool) => tool.name === "get_wall_answers")?.description, jarvisCanvasTools.answers);
});

test("Claude Code's show_on_wall refuses a page, pages on or off, before anything reaches the hub, in words that name show_page_on_wall, and its cards go as before", async () => {
  const page = { version: 1, kind: "page", id: "x", title: "X", from: "claude-code", showOn: ["wall"], seconds: 300, private: false, body: { type: "toy", summary: "S", messages: [], html: "<!doctype html>".padEnd(120, " ") } };
  for (const pages of [false, true]) {
    const either = await tools("on", pages);
    const refused = (await either.call(page)) as { result?: { content?: { text?: string }[]; isError?: boolean } };
    assert.equal(refused.result?.isError, true);
    assert.match(refused.result?.content?.[0]?.text ?? "", /^show_on_wall sends cards only: send this page unchanged with show_page_on_wall, which asks Phil before it goes up/);
    assert.deepEqual(either.sent, [], "nothing was sent");
  }
  const on = await tools("on", true);
  const envelope = { version: 1, kind: "card", id: "c", title: "C", from: "claude-code", showOn: ["wall"], seconds: 60, private: false, body: { parts: [{ type: "text", text: "Hi" }] } };
  await on.call(envelope);
  assert.deepEqual(on.sent, [envelope]);
});

test("Jarvis's copy refuses a page before anything reaches the hub, whatever the switches, so only his code sends one Claude Code wrote, and his cards go as before", async () => {
  const page = { version: 1, kind: "page", id: "x", title: "X", from: "jarvis", showOn: ["wall"], seconds: 300, private: false, body: { type: "toy", summary: "S", messages: [], html: "<!doctype html>".padEnd(120, " ") } };
  for (const pages of [false, true]) {
    const jarvis = await tools("jarvis", pages);
    const refused = (await jarvis.call(page)) as { result?: { content?: { text?: string }[]; isError?: boolean } };
    assert.deepEqual([refused.result?.isError, refused.result?.content?.[0]?.text], [true, jarvisPageWords]);
    assert.deepEqual(jarvis.sent, [], "nothing was sent");
    const card = { version: 1, kind: "card", id: "c", title: "C", from: "jarvis", showOn: ["wall"], seconds: 60, private: false, body: { parts: [{ type: "text", text: "Hi" }] } };
    await jarvis.call(card);
    assert.deepEqual(jarvis.sent, [card]);
  }
  for (const phrase of [/make_wall_page/, /Claude Code/, /offer a card/]) assert.match(jarvisPageWords, phrase);
});
