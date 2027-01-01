import { execFileSync } from "node:child_process";
import { X509Certificate, createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import http2 from "node:http2";
import net from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { Duplex } from "node:stream";
import { constants, gzipSync, zstdCompressSync } from "node:zlib";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};
const squashable = /^(text\/|font\/|image\/svg\+xml|application\/(json|javascript|wasm|manifest\+json))/;
const smallestSquashed = 512;

export const slow4g = Object.freeze({ name: "slow 4G", downBits: 1_600_000, upBits: 750_000, tripMs: 150 });

function blockOf(lines, at) {
  const inside = [];
  for (let next = at; next < lines.length; next += 1) {
    if (lines[next] === "}") return { inside, end: next };
    if (lines[next].endsWith(" {") || lines[next] === "{") {
      const inner = blockOf(lines, next + 1);
      inside.push({ line: lines[next].slice(0, -1).trim(), inside: inner.inside });
      next = inner.end;
    } else if (lines[next] !== "") inside.push({ line: lines[next], inside: null });
  }
  return { inside, end: lines.length };
}

const words = (line) => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((found) => found[1] ?? found[2]);

function pathMatches(pattern, path) {
  const parts = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${parts.join(".*")}$`, "i").test(path);
}

function goneOf(matcher) {
  const [name, file] = matcher.inside ?? [];
  const pattern = /^path_regexp (\S+)$/.exec(name?.line ?? "")?.[1];
  return matcher.inside?.length === 2 && pattern !== undefined && file.line === "not file" && file.inside === null ? new RegExp(pattern) : null;
}

function newestOf(matcher) {
  const [name, file] = matcher.inside ?? [];
  const [kind, ...tries] = words(file?.inside?.[0]?.line ?? "");
  const pattern = /^path_regexp (\S+)$/.exec(name?.line ?? "")?.[1];
  if (matcher.inside?.length !== 2 || pattern === undefined || file.line !== "file" || file.inside.length !== 2 || kind !== "try_files" || file.inside[1].line !== "try_policy most_recently_modified") return null;
  return { when: new RegExp(pattern), tries };
}

export function newestFile(root, tries) {
  const found = tries.map((path) => ({ path, facts: statSync(join(root, path), { bigint: true, throwIfNoEntry: false }) })).filter((one) => one.facts !== undefined);
  return found.reduce((best, one) => (best === null || one.facts.mtimeNs > best.facts.mtimeNs ? one : best), null)?.path ?? tries[0];
}

export function hubRules(text, settings = {}) {
  const filled = text.replace(/\{\$([A-Z_]+)(?::([^}]*))?\}/g, (_, name, otherwise) => settings[name] ?? otherwise ?? "");
  const whole = blockOf(filled.split("\n").map((line) => line.trim()), 0).inside;
  const snippets = new Map(whole.filter((one) => /^\(\w+\)$/.test(one.line)).map((one) => [one.line.slice(1, -1), one.inside]));
  const spread = (lines) => lines.flatMap((one) => {
    if (!one.line.startsWith("import ")) return [one];
    const given = snippets.get(one.line.slice(7));
    if (given === undefined) throw new Error(`the Caddyfile has no snippet called ${one.line.slice(7)}`);
    return spread(given);
  });
  const site = whole.find((one) => one.line.split(/,\s*/).includes("https://hub.home"));
  const files = site?.inside.find((one) => one.line === "handle");
  if (site === undefined || files === undefined) throw new Error("the Caddyfile has no https://hub.home site that serves files");
  const headers = Object.fromEntries((site.inside.find((one) => one.line === "header")?.inside ?? []).map((one) => words(one.line)));
  const lines = spread(files.inside);
  const matchers = new Map();
  let newest = null;
  let gone = null;
  let goneTo = null;
  for (const one of lines) {
    if (!one.line.startsWith("@")) continue;
    const small = one.line === "@small" ? newestOf(one) : null;
    if (small !== null) {
      newest = small;
      continue;
    }
    const lost = one.line === "@part_gone" ? goneOf(one) : null;
    if (lost !== null) {
      gone = lost;
      continue;
    }
    const [name, ...rest] = words(one.line);
    const not = rest[0] === "not";
    const [kind, ...patterns] = not ? rest.slice(1) : rest;
    if (one.inside !== null || kind !== "path") throw new Error(`the measuring server can't read the Caddyfile's ${name}`);
    matchers.set(name, (path) => patterns.some((pattern) => pathMatches(pattern, path)) !== not);
  }
  const named = (parts) => (parts[0]?.startsWith("@") ? [matchers.get(parts[0]), parts.slice(1)] : [() => true, parts]);
  const changes = [];
  let squash = null;
  let rewritten = false;
  for (const one of lines) {
    const [does, ...rest] = words(one.line);
    if (does === "header") {
      const [when, [name, value, swap]] = named(rest);
      changes.push({ when, name, value, swap });
    } else if (does === "encode") {
      const [when, ways] = named(rest);
      squash = { when, ways };
    } else if (one.line === "rewrite @small {file_match.relative}" && newest !== null) rewritten = true;
    else if (does === "redir" && rest.length === 2 && rest[0] === "@part_gone" && gone !== null) goneTo = rest[1];
    else if (!["root", "file_server"].includes(does) && !does.startsWith("@")) throw new Error(`the measuring server doesn't know the Caddyfile's ${does}`);
  }
  const hidden = words(lines.find((one) => one.line === "file_server")?.inside?.find((one) => one.line.startsWith("hide "))?.line ?? "").slice(1);
  return {
    hidden,
    squash,
    goneTo: (path) => (goneTo !== null && gone.test(path) ? goneTo : null),
    triesFor: (path) => (rewritten && newest.when.test(path) ? newest.tries.map((one) => one.replaceAll("{path}", path)) : [path]),
    headersFor(path) {
      const given = { ...headers };
      for (const { when, name, value, swap } of changes) {
        if (!when(path)) continue;
        const key = Object.keys(given).find((one) => one.toLowerCase() === name.toLowerCase()) ?? name;
        if (swap === undefined) given[key] = value;
        else if (given[key] !== undefined) given[key] = given[key].replaceAll(value, swap);
      }
      return given;
    },
  };
}

export function squashed(way, body) {
  if (way === "zstd") return zstdCompressSync(body, { params: { [constants.ZSTD_c_compressionLevel]: 3 } });
  return gzipSync(body, { level: 5 });
}

function slowed(socket, line, speed) {
  const turn = (busy, bits, bytes) => {
    const now = performance.now();
    line[busy] = Math.max(now, line[busy]) + (bytes * 8_000) / bits;
    return line[busy];
  };
  const inTurn = () => {
    const waiting = [];
    let timer = null;
    const pass = () => {
      timer = null;
      while (waiting.length > 0 && waiting[0].when <= performance.now() + 0.5) waiting.shift().run();
      if (waiting.length > 0) timer = setTimeout(pass, Math.max(0, waiting[0].when - performance.now()));
    };
    return (when, run) => {
      waiting.push({ when, run });
      timer ??= setTimeout(pass, Math.max(0, waiting[0].when - performance.now()));
    };
  };
  const [sent, arrives, heard] = [inTurn(), inTurn(), inTurn()];
  const opened = performance.now() + speed.tripMs;
  const slow = new Duplex({
    writableHighWaterMark: 16_384,
    read() {},
    write(chunk, _, done) {
      const own = Buffer.from(chunk);
      const pieces = [];
      for (let from = 0; from < own.length; from += 1_400) pieces.push(own.subarray(from, from + 1_400));
      const next = () => {
        const piece = pieces.shift();
        if (piece === undefined) return done();
        line.down += piece.length;
        const over = turn("downBusy", speed.downBits, piece.length + 60);
        arrives(over + speed.tripMs / 2, () => {
          if (!line.dead && !socket.destroyed) socket.write(piece);
        });
        sent(over, next);
      };
      next();
    },
    final(done) {
      arrives(line.downBusy + speed.tripMs / 2, () => {
        socket.end();
        done();
      });
    },
    destroy(error, done) {
      socket.destroy();
      done(error);
    },
  });
  socket.setNoDelay(true);
  socket.on("data", (chunk) => {
    line.up += chunk.length;
    heard(Math.max(turn("upBusy", speed.upBits, chunk.length + 60), opened) + speed.tripMs / 2, () => {
      if (!line.dead && !slow.destroyed) slow.push(chunk);
    });
  });
  socket.on("end", () => heard(line.upBusy + speed.tripMs / 2, () => slow.destroyed || slow.push(null)));
  socket.on("error", () => slow.destroy());
  socket.on("close", () => slow.destroy());
  slow.on("error", () => socket.destroy());
  return slow;
}

export function makeIdentity() {
  const folder = mkdtempSync(join(tmpdir(), "measure-hub-"));
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", join(folder, "key"), "-out", join(folder, "cert"), "-days", "2", "-subj", "/CN=hub.home", "-addext", "subjectAltName=DNS:hub.home"], { stdio: "ignore" });
    const [key, cert] = [readFileSync(join(folder, "key")), readFileSync(join(folder, "cert"))];
    const spki = new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" });
    return { key, cert, pin: createHash("sha256").update(spki).digest("base64") };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export async function openHub({ hub, caddyfile, settings, answer, speed = slow4g, apiMs = 20, compress = squashed, identity = makeIdentity() }) {
  const rules = hubRules(readFileSync(caddyfile, "utf8"), settings);
  const root = realpathSync(hub);
  const line = { downBusy: 0, upBusy: 0, down: 0, up: 0, dead: false };
  const asked = [];
  const kept = new Map();

  const sendFile = (request, response, wanted) => {
    const headers = rules.headersFor(wanted);
    const moved = rules.goneTo(wanted);
    if (moved !== null && statSync(join(root, wanted), { throwIfNoEntry: false })?.isFile() !== true) {
      response.writeHead(302, { ...headers, location: moved });
      response.end();
      return { status: 302, bytes: 0 };
    }
    const path = newestFile(root, rules.triesFor(wanted));
    const file = normalize(join(root, path.endsWith("/") ? `${path}index.html` : path));
    const inside = file.startsWith(root + sep) && !file.slice(root.length + 1).split(sep).some((part) => rules.hidden.includes(part));
    if (!inside || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, headers);
      response.end();
      return { status: 404, bytes: 0 };
    }
    const facts = statSync(file, { bigint: true });
    const type = types[extname(file)] ?? "application/octet-stream";
    const tag = `${facts.mtimeNs.toString(36)}${facts.size.toString(36)}`;
    const offered = String(request.headers["accept-encoding"] ?? "");
    const way = rules.squash?.when(path) === true ? rules.squash.ways.find((one) => offered.includes(one)) : undefined;
    const squash = way !== undefined && squashable.test(type) && facts.size >= smallestSquashed;
    const etag = squash ? `"${tag}-${way}"` : `"${tag}"`;
    const held = request.headers["if-none-match"];
    const given = { ...headers, etag, "last-modified": new Date(Number(facts.mtimeMs)).toUTCString(), ...(way === undefined ? {} : { vary: "Accept-Encoding" }) };
    if (held === undefined ? Date.parse(request.headers["if-modified-since"]) >= Math.floor(Number(facts.mtimeMs) / 1000) * 1000 : held === etag) {
      response.writeHead(304, given);
      response.end();
      return { status: 304, bytes: 0 };
    }
    const key = `${etag} ${file}`;
    if (!kept.has(key)) kept.set(key, squash ? compress(way, readFileSync(file)) : readFileSync(file));
    const body = kept.get(key);
    response.writeHead(200, { ...given, "content-type": type, ...(squash ? { "content-encoding": way } : { "content-length": body.length, "accept-ranges": "bytes" }) });
    response.end(body);
    return { status: 200, bytes: body.length };
  };

  const server = identity === null ? http2.createServer() : http2.createSecureServer({ key: identity.key, cert: identity.cert, allowHTTP1: true });
  server.on("sessionError", () => undefined);
  server.on("tlsClientError", () => undefined);
  server.on("request", (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "https://hub.home").pathname);
    const one = { at: performance.now(), method: request.method, path, url: request.url, status: 0, bytes: 0, over: null };
    asked.push(one);
    response.stream?.on("error", () => undefined);
    (response.stream ?? response).on("close", () => (one.over = performance.now()));
    if (!path.startsWith("/api/")) {
      Object.assign(one, sendFile(request, response, path));
      return;
    }
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      setTimeout(async () => {
        const reply = await answer({ method: request.method, url: request.url, body });
        if (response.stream?.destroyed) return;
        one.status = reply.status;
        one.bytes = Buffer.byteLength(reply.body);
        response.writeHead(reply.status, { ...rules.headersFor(path), "content-type": reply.type ?? "application/json; charset=utf-8" });
        response.end(reply.body);
      }, apiMs);
    });
  });

  const sockets = new Set();
  const door = net.createServer({ allowHalfOpen: true }, (socket) => {
    if (line.refuse) return socket.destroy();
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    server.emit("connection", slowed(socket, line, speed));
  });
  await new Promise((done) => door.listen(0, "127.0.0.1", done));
  return {
    port: door.address().port,
    asked,
    line,
    rules,
    gone(how) {
      line.refuse = how === "none";
      line.dead = how === "silent";
      if (how === "none") for (const socket of sockets) socket.destroy();
    },
    drop() {
      for (const socket of sockets) socket.destroy();
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((done) => door.close(done));
    },
  };
}

export function fromReplies(replies) {
  return async ({ method, url, body = "" }) => {
    const path = url.split("?")[0];
    const key = [`${method} ${url}`, `${method} ${path}`, url, path].find((name) => name in replies);
    const kept = key === undefined ? undefined : replies[key];
    const reply = typeof kept === "function" ? await kept({ method, path: url, body: body === "" ? null : JSON.parse(body) }) : kept;
    if (reply instanceof Response) return { status: reply.status, type: reply.headers.get("content-type") ?? undefined, body: Buffer.from(await reply.clone().arrayBuffer()) };
    return JSON.stringify(reply) === undefined ? { status: 404, body: '{"error":"switched off"}' } : { status: 200, body: JSON.stringify(reply) };
  };
}

export function fromApi(address, token) {
  const to = new URL(address);
  return ({ method, url, body }) =>
    new Promise((done) => {
      const headers = { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Bearer ${token}` }) };
      const asking = http.request({ host: to.hostname, port: to.port, method, path: url.replace(/^\/api/, ""), headers }, (reply) => {
        const parts = [];
        reply.on("data", (chunk) => parts.push(chunk));
        reply.on("end", () => done({ status: reply.statusCode, type: reply.headers["content-type"], body: Buffer.concat(parts) }));
      });
      asking.on("error", () => done({ status: 502, body: "" }));
      asking.end(body === "" ? undefined : body);
    });
}
