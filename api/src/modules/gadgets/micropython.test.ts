import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createPython, mostPythonBytes, pythonFiles, pythonHost, pythonWhys, type Chip, type PythonFile } from "./micropython.js";
import { chipUnknown, picoOff } from "./pico-routes.js";
import { gadgetsCallers, gadgetsGuest } from "./routes.js";
import { gadgetsApp, hub, jarvis, phone } from "./test-app.js";

const bytes = Buffer.from("made-up MicroPython");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const files: Record<Chip, PythonFile> = { rp2040: { name: "one.uf2", board: "Pico W", sha256 }, rp2350: { name: "two.uf2", board: "Pico 2 W", sha256: "0".repeat(64) } };

function pretend(answer: () => Response | Promise<Response> = () => new Response(bytes)) {
  const asked: { url: string; how: RequestInit | undefined }[] = [];
  const fetcher = (async (url: string, how?: RequestInit) => {
    asked.push({ url, how });
    return answer();
  }) as typeof fetch;
  return { asked, fetcher };
}

test("MicroPython is fetched once for two asks, from its own site only, and never through a redirect", async () => {
  const { asked, fetcher } = pretend();
  const python = createPython(fetcher, files);
  const both = await Promise.all([python.file("rp2040"), python.file("rp2040")]);
  assert.deepEqual(both, [bytes, bytes]);
  assert.deepEqual(asked.map((one) => [one.url, one.how?.redirect]), [[`${pythonHost}one.uf2`, "error"]]);
  assert.equal(pythonHost, "https://micropython.org/resources/firmware/");
});

test("a file that isn't the one the hub knows is never handed on, nor one that's too big, and a failure isn't kept", async () => {
  await assert.rejects(createPython(pretend().fetcher, files).file("rp2350"), { message: pythonWhys.changed });
  await assert.rejects(createPython(pretend(() => new Response(Buffer.alloc(mostPythonBytes + 1))).fetcher, files).file("rp2040"), { message: pythonWhys.away });
  let up = false;
  const python = createPython(pretend(() => (up ? new Response(bytes) : new Response("", { status: 503 }))).fetcher, files);
  await assert.rejects(python.file("rp2040"), { message: pythonWhys.away });
  up = true;
  assert.deepEqual(await python.file("rp2040"), bytes);
});

test("each board's real file has a whole SHA-256 of its own", () => {
  const all = Object.values(pythonFiles);
  for (const file of all) assert.match(file.sha256, /^[0-9a-f]{64}$/);
  assert.equal(new Set(all.flatMap((file) => [file.sha256, file.name])).size, 4);
});

test("only the phone's login gets it, never in guest mode, and only with Pico gadgets on", async () => {
  const { asked, fetcher } = pretend();
  const { app, modes } = await gadgetsApp({ PICO_GADGETS: "on" }, { python: createPython(fetcher, files) });
  const url = "/gadgets/pico/python/rp2040";
  for (const headers of [hub, jarvis]) assert.deepEqual((await app.inject({ url, headers })).json(), gadgetsCallers);
  assert.equal((await app.inject({ url })).statusCode, 401);
  const wrong = await app.inject({ url: "/gadgets/pico/python/esp32", cookies: phone });
  assert.deepEqual([wrong.statusCode, wrong.json()], [404, chipUnknown]);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await app.inject({ url, cookies: phone })).json(), gadgetsGuest);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  assert.equal(asked.length, 0);
  const got = await app.inject({ url, cookies: phone });
  assert.deepEqual([got.statusCode, got.headers["content-type"], got.rawPayload], [200, "application/octet-stream", bytes]);
  const changed = await app.inject({ url: "/gadgets/pico/python/rp2350", cookies: phone });
  assert.deepEqual([changed.statusCode, changed.json()], [502, { error: pythonWhys.changed }]);
  await app.close();
  const off = await gadgetsApp();
  assert.deepEqual((await off.app.inject({ url, cookies: phone })).json(), picoOff);
  await off.app.close();
});
