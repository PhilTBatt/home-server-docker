import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { Notification } from "../notify/notifier.js";
import { zipsRoutes } from "./routes.js";

const placed = { what: "placed", file: "batch-made-up.zip", about: "A made up chat" };

async function tell(body: unknown, { caller = "hub" as Caller, topic = "made-up", fails = false } = {}) {
  const sent: Notification[] = [];
  const app = Fastify();
  app.decorateRequest("caller", caller);
  await app.register(zipsRoutes, {
    ntfyTopic: topic,
    send: async (_topic, notification) => {
      if (fails) throw new Error("no");
      sent.push(notification);
    },
  });
  const { statusCode } = await app.inject({ method: "POST", url: "/told", payload: body as object });
  await app.close();
  return { statusCode, sent };
}

test("a zip that's come tells the phone its name and who it says it's from, and opens the inbox", async () => {
  const { statusCode, sent } = await tell(placed);
  assert.equal(statusCode, 200);
  assert.equal(sent.length, 1);
  assert.match(sent[0]?.message ?? "", /^batch-made-up\.zip is waiting in patches\. Who it says it's from: "A made up chat"\. Nothing goes in until you apply it/);
  assert.equal(sent[0]?.click, "https://hub.home/#jarvis/inbox");
});

test("one turned away is told too, with why", async () => {
  const { sent } = await tell({ ...placed, what: "refused", about: "it isn't a zip file" });
  assert.equal(sent[0]?.title, "A zip from Claude was turned away");
  assert.equal(sent[0]?.message, "The new batch-made-up.zip wasn't put in patches: it isn't a zip file.");
});

test("only the hub's own token may say so", async () => {
  for (const caller of ["jarvis", "login", "wall", "none"] as const) assert.deepEqual(await tell(placed, { caller }), { statusCode: 403, sent: [] });
});

test("anything of another shape is refused, and nothing is sent", async () => {
  for (const body of [{}, { ...placed, what: "applied" }, { ...placed, file: "x.zip" }, { ...placed, file: "batch-a.zip\nb" }, { ...placed, about: "a\nb c" }, { ...placed, about: "x".repeat(301) }]) assert.deepEqual(await tell(body), { statusCode: 400, sent: [] });
});

test("with no phone to tell it's a 404, and with ntfy not answering a 502, so the script knows which to try again", async () => {
  assert.equal((await tell(placed, { topic: "" })).statusCode, 404);
  assert.equal((await tell(placed, { fails: true })).statusCode, 502);
});
