import { subscribe } from "node:diagnostics_channel";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const nothing = () => ({ reads: 0, readBytes: 0, writes: 0, writeBytes: 0, syncs: 0, looks: 0, out: 0 });
let tally = nothing();
let byPath = {};
const seen = (path, what, bytes = 0) => {
  if (typeof path !== "string" || path.includes("/node_modules/") || path.includes("/dist/")) return;
  if (what === "read") {
    tally.reads += 1;
    tally.readBytes += bytes;
  } else if (what === "write") {
    tally.writes += 1;
    tally.writeBytes += bytes;
  } else tally.looks += 1;
  const kept = path.replace(/(?:\.[0-9a-f]{16}\.saving|\.\d+\.\d+\.tmp|\.tmp)$/, "");
  const row = (byPath[kept] ??= { read: 0, write: 0, look: 0, readBytes: 0, writeBytes: 0 });
  row[what] += 1;
  if (what !== "look") row[`${what}Bytes`] += bytes;
};
const sizeOf = (value) => (typeof value === "string" ? Buffer.byteLength(value) : (value?.byteLength ?? 0));
const real = { ...fs.promises };
fs.promises.readFile = async (path, ...more) => {
  const given = await real.readFile(path, ...more).catch((error) => {
    seen(path, "read");
    throw error;
  });
  seen(path, "read", sizeOf(given));
  return given;
};
for (const way of ["writeFile", "appendFile"])
  fs.promises[way] = async (path, data, ...more) => {
    seen(path, "write", sizeOf(data));
    return real[way](path, data, ...more);
  };
for (const way of ["readdir", "stat", "lstat", "access"])
  fs.promises[way] = async (path, ...more) => {
    seen(path, "look");
    return real[way](path, ...more);
  };
fs.promises.open = async (path, ...more) => {
  const handle = await real.open(path, ...more);
  const plain = { read: handle.read.bind(handle), readFile: handle.readFile.bind(handle), write: handle.write.bind(handle), writeFile: handle.writeFile.bind(handle), sync: handle.sync.bind(handle) };
  handle.read = async (...args) => {
    const given = await plain.read(...args);
    seen(path, "read", given.bytesRead);
    return given;
  };
  handle.readFile = async (...args) => {
    const given = await plain.readFile(...args);
    seen(path, "read", sizeOf(given));
    return given;
  };
  handle.write = async (...args) => {
    const given = await plain.write(...args);
    seen(path, "write", given.bytesWritten);
    return given;
  };
  handle.writeFile = async (data, ...args) => {
    seen(path, "write", sizeOf(data));
    return plain.writeFile(data, ...args);
  };
  handle.sync = async () => {
    tally.syncs += 1;
    return plain.sync();
  };
  return handle;
};
syncBuiltinESMExports();
subscribe("undici:request:create", () => (tally.out += 1));

const routes = [];
subscribe("fastify.initialization", ({ fastify }) => {
  fastify.addHook("onRoute", (route) => {
    for (const method of [route.method].flat()) routes.push(`${method} ${route.url}`);
  });
});

process.on("message", ({ id, what, garbage }) => {
  if (what === "routes") process.send({ id, done: [...new Set(routes)] });
  if (what !== "counts") return;
  if (garbage === true) globalThis.gc?.();
  const cpu = process.cpuUsage();
  const use = process.memoryUsage();
  process.send({ id, done: { cpuMs: (cpu.user + cpu.system) / 1000, heapMb: use.heapUsed / 1e6, rssMb: use.rss / 1e6, bufferMb: (use.external + use.arrayBuffers) / 1e6, tally, byPath } });
  tally = nothing();
  byPath = {};
});
