import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { strictValidation } from "./validation.js";

test("strict checking is exactly no type changes, no dropped fields and no filled-in defaults", () => {
  assert.deepEqual(strictValidation, { coerceTypes: false, removeAdditional: false, useDefaults: false });
});

test("with strict checking, a schema refuses what Fastify's own settings would quietly change, drop or fill in", async () => {
  const seen: unknown[] = [];
  const schema = { body: { type: "object", additionalProperties: false, required: ["on"], properties: { on: { type: "boolean" }, most: { type: "integer", default: 5 } } } };
  const strict = Fastify({ ajv: { customOptions: strictValidation } });
  strict.post("/", { schema }, async (request) => (seen.push(request.body), { ok: true }));
  const loose = Fastify();
  loose.post("/", { schema }, async (request) => (seen.push(request.body), { ok: true }));
  for (const payload of [{ on: "true" }, { on: null }, { on: true, most: null }, { on: true, most: "7" }, { on: true, extra: 1 }]) {
    assert.equal((await strict.inject({ method: "POST", url: "/", payload })).statusCode, 400, `strict: ${JSON.stringify(payload)}`);
    assert.equal((await loose.inject({ method: "POST", url: "/", payload })).statusCode, 200, `Fastify's own: ${JSON.stringify(payload)}`);
  }
  assert.deepEqual(seen, [{ on: true, most: 5 }, { on: false, most: 5 }, { on: true, most: 0 }, { on: true, most: 7 }, { on: true, most: 5 }], "Fastify's own settings turned each into something else");
  seen.length = 0;
  assert.equal((await strict.inject({ method: "POST", url: "/", payload: { on: false } })).statusCode, 200);
  assert.deepEqual(seen, [{ on: false }], "no default is filled in");
});
