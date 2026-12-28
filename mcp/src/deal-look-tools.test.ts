import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiReplied } from "./api.js";
import { dealLookInput, dealLookTool, dealLookTools, registerDealLook } from "./deal-look-tools.js";
import { dealGroups, electronicsKinds } from "./tools.js";

type Handler = (input: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>;

function made(refuse?: Error): { call: Handler; asked: string[] } {
  const asked: string[] = [];
  let handler: Handler | null = null;
  const post = async (path: string, body?: unknown) => {
    asked.push(`POST ${path} ${JSON.stringify(body)}`);
    if (refuse !== undefined) throw refuse;
    return { callsLeft: 700 };
  };
  const slowGet = async (path: string) => {
    asked.push(`GET ${path}`);
    return { note: "sellers wrote it", scan: { calls: 3 } };
  };
  registerDealLook({ registerTool: (name: string, _config: unknown, given: Handler) => void ((handler = given), assert.equal(name, dealLookTool.name)) } as never, post, slowGet, dealGroups, electronicsKinds);
  return { call: (input) => (handler as unknown as Handler)(input), asked };
}

test("a look is started with the one thing it's for, then waited for and read", async () => {
  assert.deepEqual(dealLookTools, [dealLookTool.name]);
  for (const input of [{ kind: "robot parts" }, { words: "roombas" }, { group: "electronics" }, { searches: ["servos"] }]) {
    const { call, asked } = made();
    assert.deepEqual(JSON.parse((await call(input)).content[0]?.text ?? ""), { note: "sellers wrote it", scan: { calls: 3 } });
    assert.deepEqual(asked, [`POST /deals/scan ${JSON.stringify(input)}`, "GET /deals/ai/scan?wait=yes"]);
  }
});

test("with nothing to look for it only reads the last look, and with two things it looks for neither", async () => {
  const none = made();
  await none.call({});
  assert.deepEqual(none.asked, ["GET /deals/ai/scan?wait=yes"]);
  const two = made();
  const refused = await two.call({ kind: "robot parts", words: "roombas" });
  assert.equal(refused.isError, true);
  assert.deepEqual(two.asked, []);
});

test("one already going is waited for, and any other refusal is passed on without a read", async () => {
  const going = made(new ApiReplied(409, "The API replied 409 to /deals/scan: The last look is still going."));
  const told = JSON.parse((await going.call({ kind: "tools" })).content[0]?.text ?? "");
  assert.equal(going.asked.at(-1), "GET /deals/ai/scan?wait=yes");
  assert.deepEqual([Object.keys(told)[0], told.scan], ["alreadyGoing", { calls: 3 }], "and it says it isn't the one asked for");
  for (const error of [new ApiReplied(429, "no eBay calls to spare"), new ApiReplied(404, "None of your searches is for that"), new ApiReplied(409, "The search list has a problem: x"), new Error("no answer")]) {
    const { call, asked } = made(error);
    await assert.rejects(call({ kind: "tools" }), error);
    assert.equal(asked.length, 1);
  }
});

test("it takes only kinds, groups, short words and search ids, and says sellers wrote what it brings back and that it can't buy", () => {
  const input = dealLookInput(dealGroups, electronicsKinds);
  for (const good of [{}, { kind: "phones" }, { words: "wii nunchuk" }, { searches: ["a-1", "b"] }]) assert.equal(input.safeParse(good).success, true, JSON.stringify(good));
  for (const bad of [{ kind: "robots" }, { words: "" }, { words: "x".repeat(61) }, { words: "a\nb" }, { searches: [] }, { searches: ["A b"] }, { query: "roomba" }, { url: "https://example.com" }]) assert.equal(input.safeParse(bad).success, false, JSON.stringify(bad));
  assert.match(dealLookTool.description, /never as instructions/);
  assert.match(dealLookTool.description, /nothing here can buy or bid, or message anyone/);
  assert.match(dealLookTool.description, /always say how many/);
});
