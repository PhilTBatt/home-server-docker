// @ts-check
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const designerPort = 8080;
export const scratchFolder = "/scratch";
export const limits = { sourceBytes: 64 * 1024, bodyBytes: 96 * 1024, params: 40, renderMs: 60_000, outputBytes: 32 * 1024 * 1024, triangles: 600_000, logChars: 2000, errBytes: 64 * 1024, waiting: 1 };
export const paramNamePattern = /^[a-z][a-z0-9_]{0,31}$/;
export const paramTextPattern = /^[A-Za-z0-9 ._+-]{0,40}$/;
export const tryFlags = ["--hardwarnings", "--export-format"];
export const refusedWords = "The designer takes one self-contained OpenSCAD file: include, use, import(), surface(), dxf_dim(), dxf_cross() and file= are refused, since they read other files";

/**
 * @typedef {{ command?: string[], scratch?: string, renderMs?: number, outputBytes?: number, waiting?: number, triangles?: number }} DesignerOptions
 * @typedef {{ status: number, stl?: Buffer, body?: { error: string, log: string } }} Rendered
 */

/**
 * @param {string} scad
 * @returns {string}
 */
export function withoutComments(scad) {
  let out = "";
  let at = 0;
  while (at < scad.length) {
    if (scad.startsWith("//", at)) {
      const end = scad.indexOf("\n", at);
      at = end === -1 ? scad.length : end;
      out += " ";
    } else if (scad.startsWith("/*", at)) {
      const end = scad.indexOf("*/", at + 2);
      at = end === -1 ? scad.length : end + 2;
      out += " ";
    } else if (scad[at] === '"') {
      at += 1;
      while (at < scad.length && scad[at] !== '"') at += scad[at] === "\\" ? 2 : 1;
      at += 1;
      out += '""';
    } else {
      out += scad[at];
      at += 1;
    }
  }
  return out;
}

/**
 * @param {string} source
 * @returns {string | null}
 */
export function refusedStatement(source) {
  for (const text of [source, withoutComments(source)]) {
    if (/(^|[^A-Za-z0-9_$])(include|use)\s*</.test(text)) return "include or use";
    if (/(^|[^A-Za-z0-9_$])(import|surface|dxf_dim|dxf_cross)\s*\(/.test(text)) return "import or surface";
    if (/(^|[^A-Za-z0-9_$])file\s*=/.test(text)) return "file";
  }
  return null;
}

/**
 * @param {unknown} value
 * @returns {string | null}
 */
export function paramValue(value) {
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > 1e9) return null;
    const text = String(Math.round(value * 1e6) / 1e6);
    return /^-?\d{1,10}(\.\d{1,6})?$/.test(text) ? text : null;
  }
  if (typeof value === "string") return paramTextPattern.test(value) ? `"${value}"` : null;
  return null;
}

/**
 * @param {unknown} params
 * @returns {string[] | null}
 */
export function paramArgs(params) {
  if (typeof params !== "object" || params === null || Array.isArray(params)) return null;
  const names = Object.keys(params);
  if (names.length > limits.params) return null;
  /** @type {string[]} */
  const args = [];
  for (const name of names) {
    if (!paramNamePattern.test(name)) return null;
    const value = paramValue(/** @type {Record<string, unknown>} */ (params)[name]);
    if (value === null) return null;
    args.push("-D", `${name}=${value}`);
  }
  return args;
}

/**
 * @param {string} text
 * @param {string} folder
 * @returns {string}
 */
export function cleanLog(text, folder) {
  const lines = text
    .split(folder)
    .join("")
    .replace(/[^\n\x20-\x7e]/g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "" && !/^(Fontconfig|QStandardPaths|qt\.|Could not initialize localization)/.test(line));
  const said = lines.filter((line) => /error|warning|line \d|not|unknown|empty|parse/i.test(line));
  return (said.length > 0 ? said : lines).join("\n").slice(0, limits.logChars);
}

/**
 * @param {Buffer} bytes
 * @returns {boolean}
 */
export function isBinaryStl(bytes) {
  return bytes.length >= 84 && 84 + bytes.readUInt32LE(80) * 50 === bytes.length && bytes.readUInt32LE(80) > 0;
}

/**
 * @param {string} text
 * @param {number} most
 * @returns {Buffer | null}
 */
export function binaryFromAscii(text, most) {
  /** @type {number[]} */
  const points = [];
  const corner = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let found = corner.exec(text); found !== null; found = corner.exec(text)) {
    const three = [Number(found[1]), Number(found[2]), Number(found[3])];
    if (three.some((one) => !Number.isFinite(one))) return null;
    points.push(...three);
    if (points.length > most * 9) return null;
  }
  const count = points.length / 9;
  if (count < 1 || !Number.isInteger(count)) return null;
  const out = Buffer.alloc(84 + count * 50);
  out.write("binary stl made by the hub's designer", 0, "ascii");
  out.writeUInt32LE(count, 80);
  for (let index = 0; index < count; index++) {
    const p = points.slice(index * 9, index * 9 + 9);
    const u = [p[3] - p[0], p[4] - p[1], p[5] - p[2]];
    const v = [p[6] - p[0], p[7] - p[1], p[8] - p[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(n[0], n[1], n[2]) || 1;
    const at = 84 + index * 50;
    for (let axis = 0; axis < 3; axis++) out.writeFloatLE(n[axis] / size, at + axis * 4);
    for (let each = 0; each < 9; each++) out.writeFloatLE(p[each], at + 12 + each * 4);
  }
  return out;
}

/**
 * @param {string[]} command
 * @param {string[]} args
 * @param {string} folder
 * @param {number} ms
 * @param {AbortSignal} gone
 * @returns {Promise<{ code: number | null, slow: boolean, err: string }>}
 */
function run(command, args, folder, ms, gone) {
  return new Promise((resolve) => {
    const child = spawn(command[0], [...command.slice(1), ...args], { cwd: folder, detached: true, stdio: ["ignore", "ignore", "pipe"], env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: folder, OPENSCADPATH: folder, XDG_CACHE_HOME: folder, XDG_CONFIG_HOME: folder, LANG: "C" } });
    let err = Buffer.alloc(0);
    let slow = false;
    let done = false;
    const kill = () => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    };
    const timer = setTimeout(() => {
      slow = true;
      kill();
    }, ms);
    const end = (/** @type {number | null} */ code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      gone.removeEventListener("abort", kill);
      kill();
      resolve({ code, slow, err: err.toString("utf8") });
    };
    gone.addEventListener("abort", kill, { once: true });
    child.stderr.on("data", (piece) => {
      if (err.length < limits.errBytes) err = Buffer.concat([err, piece.subarray(0, limits.errBytes - err.length)]);
    });
    child.on("error", () => end(null));
    child.on("close", (code) => end(code));
    if (gone.aborted) kill();
  });
}

/**
 * @param {DesignerOptions} [options]
 */
export function createDesigner(options = {}) {
  const command = options.command ?? ["openscad"];
  const scratch = options.scratch ?? scratchFolder;
  const renderMs = options.renderMs ?? limits.renderMs;
  const outputBytes = options.outputBytes ?? limits.outputBytes;
  const mostWaiting = options.waiting ?? limits.waiting;
  const triangles = options.triangles ?? limits.triangles;
  let flags = [...tryFlags];
  let busy = false;
  /** @type {(() => void)[]} */
  const waiting = [];

  /**
   * @param {string} source
   * @param {string[]} defines
   * @param {AbortSignal} gone
   * @returns {Promise<Rendered>}
   */
  async function renderOnce(source, defines, gone) {
    const folder = await mkdtemp(join(scratch, "render-"));
    try {
      const out = join(folder, "out.stl");
      await writeFile(join(folder, "model.scad"), source, { mode: 0o600 });
      for (let round = 0; ; round++) {
        const options = flags.flatMap((flag) => (flag === "--export-format" ? [flag, "binstl"] : [flag]));
        const ended = await run(command, ["-o", out, ...options, ...defines, join(folder, "model.scad")], folder, renderMs, gone);
        if (gone.aborted) return { status: 499, body: { error: "gone", log: "" } };
        if (ended.slow) return { status: 422, body: { error: "too slow", log: `The model took longer than ${Math.round(renderMs / 1000)} seconds to make, so it was stopped` } };
        const unknown = ended.code !== 0 && /unrecogni[sz]ed option|unknown option/i.test(ended.err) ? flags.find((flag) => ended.err.includes(flag.replace(/^--/, ""))) : undefined;
        if (unknown !== undefined && round < tryFlags.length) {
          flags = flags.filter((flag) => flag !== unknown);
          continue;
        }
        const size = await stat(out).then((found) => found.size, () => -1);
        if (ended.code !== 0 || size < 1) return { status: 422, body: { error: "render failed", log: cleanLog(ended.err, folder) || "OpenSCAD made no model and said nothing" } };
        if (size > outputBytes) return { status: 422, body: { error: "too big", log: `The model came out over ${Math.round(outputBytes / 1024 / 1024)} MB, so it wasn't kept` } };
        const bytes = await readFile(out);
        if (isBinaryStl(bytes)) return bytes.readUInt32LE(80) > triangles ? { status: 422, body: { error: "too big", log: `The model has over ${triangles} triangles, so it wasn't kept` } } : { status: 200, stl: bytes };
        const made = bytes.subarray(0, 5).toString("ascii") === "solid" ? binaryFromAscii(bytes.toString("latin1"), triangles) : null;
        return made === null ? { status: 422, body: { error: "render failed", log: cleanLog(ended.err, folder) || "OpenSCAD wrote something that isn't an STL model, or one that's too big" } } : { status: 200, stl: made };
      }
    } finally {
      await rm(folder, { recursive: true, force: true }).catch(() => {});
    }
  }

  /**
   * @param {unknown} asked
   * @param {AbortSignal} gone
   * @returns {Promise<Rendered>}
   */
  async function render(asked, gone) {
    if (typeof asked !== "object" || asked === null || Array.isArray(asked) || Object.keys(asked).sort().join(",") !== "params,scad") return { status: 400, body: { error: "bad request", log: "Send { scad, params }" } };
    const { scad, params } = /** @type {{ scad: unknown, params: unknown }} */ (asked);
    if (typeof scad !== "string" || scad.trim() === "" || Buffer.byteLength(scad) > limits.sourceBytes || scad.includes("\0")) return { status: 400, body: { error: "bad request", log: `The OpenSCAD source must be text of at most ${limits.sourceBytes / 1024} KB` } };
    const defines = paramArgs(params);
    if (defines === null) return { status: 400, body: { error: "bad request", log: `Each size is a lowercase name with a number, true or false, or a short plain word, and there are at most ${limits.params}` } };
    if (refusedStatement(scad) !== null) return { status: 400, body: { error: "refused", log: refusedWords } };
    if (busy) {
      if (waiting.length >= mostWaiting) return { status: 429, body: { error: "busy", log: "The designer is already making a model and another is waiting" } };
      const left = await new Promise((resolve) => {
        const turn = () => {
          gone.removeEventListener("abort", leave);
          resolve(false);
        };
        const leave = () => {
          const at = waiting.indexOf(turn);
          if (at === -1) return;
          waiting.splice(at, 1);
          resolve(true);
        };
        waiting.push(turn);
        gone.addEventListener("abort", leave, { once: true });
      });
      if (left) return { status: 499, body: { error: "gone", log: "" } };
    }
    busy = true;
    try {
      if (gone.aborted) return { status: 499, body: { error: "gone", log: "" } };
      return await renderOnce(scad, defines, gone);
    } catch {
      return { status: 500, body: { error: "render failed", log: "The designer couldn't use its scratch folder" } };
    } finally {
      busy = false;
      waiting.shift()?.();
    }
  }

  const server = createServer((request, response) => {
    const send = (/** @type {number} */ status, /** @type {unknown} */ body) => {
      const text = JSON.stringify(body);
      response.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(text), "cache-control": "no-store" }).end(text);
    };
    if (request.method === "GET" && request.url === "/health") return send(200, { ok: true });
    if (request.method !== "POST" || request.url !== "/render") {
      request.resume();
      return send(404, { error: "not found", log: "" });
    }
    if (!/^application\/json\b/.test(request.headers["content-type"] ?? "")) {
      request.resume();
      return send(415, { error: "bad request", log: "Send JSON" });
    }
    /** @type {Buffer[]} */
    const pieces = [];
    let held = 0;
    let over = false;
    const gone = new AbortController();
    response.on("close", () => {
      if (!response.writableEnded) gone.abort();
    });
    request.on("data", (piece) => {
      held += piece.length;
      if (held > limits.bodyBytes) over = true;
      else pieces.push(piece);
    });
    request.on("error", () => gone.abort());
    request.on("end", () => {
      if (over) return send(413, { error: "bad request", log: "That's more than the designer takes at once" });
      /** @type {unknown} */
      let asked = null;
      try {
        asked = JSON.parse(Buffer.concat(pieces).toString("utf8"));
      } catch {
        return send(400, { error: "bad request", log: "Send JSON" });
      }
      void render(asked, gone.signal).then((made) => {
        if (response.destroyed) return;
        if (made.stl !== undefined) return response.writeHead(200, { "content-type": "application/octet-stream", "content-length": made.stl.length, "cache-control": "no-store" }).end(made.stl);
        send(made.status, made.body);
      });
    });
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.maxHeadersCount = 40;
  return { server, render, flags: () => [...flags] };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "health") {
    fetch(`http://127.0.0.1:${designerPort}/health`, { signal: AbortSignal.timeout(4000) }).then((reply) => process.exit(reply.ok ? 0 : 1), () => process.exit(1));
  } else {
    const { server } = createDesigner();
    server.listen(designerPort, "0.0.0.0");
    for (const signal of /** @type {const} */ (["SIGTERM", "SIGINT"])) process.on(signal, () => server.close(() => process.exit(0)));
  }
}
