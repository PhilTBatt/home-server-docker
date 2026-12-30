import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

let route = null;

async function makeRoute(repo) {
  const api = join(repo, "api");
  const require = createRequire(join(api, "package.json"));
  const Fastify = require("fastify");
  const fromApi = (name) => import(pathToFileURL(join(api, "dist/modules/canvas", name)).href);
  const { envelopeSchemaFor, strictValidation, limits } = await fromApi("format.js");
  const { envelopeProblems } = await fromApi("checks.js");
  const app = Fastify({ logger: false, bodyLimit: limits.bodyBytes, ajv: { customOptions: { ...strictValidation, allErrors: true } } });
  app.post("/check", { schema: { body: envelopeSchemaFor({ kinds: ["page"] }) }, attachValidation: true }, async (request) => {
    if (request.validationError) return { problems: request.validationError.validation.map((one) => `${one.instancePath || "envelope"} ${one.message}`) };
    return { problems: envelopeProblems(request.body, Date.now()) };
  });
  await app.ready();
  return app;
}

export async function checkEnvelope(repo, envelope) {
  route ??= await makeRoute(repo);
  const reply = await route.inject({ method: "POST", url: "/check", payload: envelope });
  const said = reply.json();
  return said.problems ?? [`the hub would answer ${reply.statusCode}: ${said.message}`];
}
