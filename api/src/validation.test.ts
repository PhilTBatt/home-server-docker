import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { checkedOnce, strictChecks, strictValidation } from "./validation.js";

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

const saidBy = async (app: ReturnType<typeof Fastify>, payload: unknown) => {
  const reply = await app.inject({ method: "POST", url: "/", payload: payload as object });
  return reply.statusCode === 200 ? "yes" : (reply.json() as { message: string }).message;
};

test("a check that two apps both write is made once, still answers each of them right, and is never taken for one that differs", async () => {
  let made = 0;
  const once = checkedOnce();
  const wants = (type: string) => {
    const app = Fastify({
      ajv: {
        customOptions: strictValidation,
        onCreate: (checks) => {
          const compile = checks.compile.bind(checks);
          checks.compile = ((schema: never) => ((made += 1), compile(schema))) as typeof checks.compile;
          once(checks);
        }
      }
    });
    app.post("/", { schema: { body: { type: "object", additionalProperties: false, required: ["on"], properties: { on: { type } } } } }, async () => ({}));
    return app;
  };
  const [first, second, other] = [wants("boolean"), wants("boolean"), wants("integer")];
  await Promise.all([first.ready(), second.ready()]);
  assert.equal(made, 1, "the second app uses the first one's");
  await other.ready();
  assert.equal(made, 2, "one that differs is made for itself");
  const answers = await Promise.all([saidBy(first, { on: 5 }), saidBy(second, {}), saidBy(other, { on: 5 }), saidBy(first, { on: true }), saidBy(second, { on: true, off: 1 }), saidBy(other, { on: true })]);
  assert.deepEqual(answers, ["body/on must be boolean", "body must have required property 'on'", "yes", "yes", "body must NOT have additional properties", "body/on must be integer"]);
});

test("a schema that's wrong still stops every app that has it, not only the first", async () => {
  for (const time of ["first", "second"]) {
    const app = Fastify({ ajv: strictChecks });
    app.post("/", { schema: { body: { type: "no such type" } } }, async () => ({}));
    await assert.rejects(async () => await app.ready(), /Failed building the validation schema for POST: \//, time);
  }
});
