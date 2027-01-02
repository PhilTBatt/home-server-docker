import { Buffer } from "./node/buffer.mjs";
import * as fs from "./node/fs.mjs";
import { ask as askServer, servers } from "./node/http.mjs";
import { dirname } from "./node/path.mjs";
import { channel } from "./node/small.mjs";
import { load } from "demo-made";
import { fillFiles } from "./files.mjs";
import { createDemoHouse } from "./house.mjs";
import { startJarvis } from "./jarvis.mjs";
import { wordsAsSound } from "./jarvis-words.mjs";
import { settings, tokens } from "./settings.mjs";

const folders = ["/data", "/deals", "/expiry", "/memory/inbox", "/brain", "/chores/requests", "/chores/results", "/spotify", "/google", "/projector", "/decisions", "/var/log/wifi-watchdog", "/var/lib/home-hub/scout", "/tmp", "/app"];
const outside = (host) => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(`connect ENETUNREACH ${host}`), { code: "ENETUNREACH", syscall: "connect" }) });
const notes = { missed: {}, errors: [], logs: [], jarvis: [] };
export const seen = () => ({ missed: { ...notes.missed }, errors: [...notes.errors], logs: [...notes.logs], jarvis: [...notes.jarvis] });
export { fs };

function put(path, value) {
  fs.mkdirSync(dirname(path), { recursive: true });
  fs.writeFileSync(path, typeof value === "string" || value instanceof Uint8Array ? value : `${JSON.stringify(value)}\n`);
}

function pretendOutside(house, inside) {
  const told = (what, message) => channel(`undici:request:${what}`).publish(message);
  globalThis.fetch = async (input, init) => {
    const asked = new Request(input, init);
    const url = new URL(asked.url);
    init?.signal?.throwIfAborted();
    if (url.hostname === "hub.invalid") return await inside(url, asked);
    const host = (asked.headers.get("x-lab-target") ?? url.hostname).toLowerCase();
    const body = ["GET", "HEAD"].includes(asked.method) ? "" : await asked.text();
    const request = { origin: `https://${host}` };
    told("create", { request });
    const reply = await house.answer({ method: asked.method, host, path: url.pathname, query: url.searchParams, body, headers: Object.fromEntries(asked.headers) }, Date.now());
    if (reply === "refused") {
      told("error", { request, error: outside(host).cause });
      throw outside(host);
    }
    if (reply.status === 404) notes.missed[`${asked.method} ${host}${url.pathname}`] = (notes.missed[`${asked.method} ${host}${url.pathname}`] ?? 0) + 1;
    told("headers", { request, response: { statusCode: reply.status } });
    return new Response(reply.body, { status: reply.status, headers: reply.headers });
  };
}

function inMemory(url, asked) {
  return new Promise((done, refuse) => {
    asked.arrayBuffer().then((buffer) => {
      const pieces = new TransformStream();
      const writer = pieces.writable.getWriter();
      const none = (status) => [204, 205, 304].includes(status);
      const leave = askServer(servers.at(-1), { method: asked.method, url: `${url.pathname}${url.search}`, headers: { host: "api", ...Object.fromEntries(asked.headers), ...(buffer.byteLength > 0 ? { "content-length": String(buffer.byteLength) } : {}) }, body: new Uint8Array(buffer), from: "127.0.0.1" }, (told) => {
        if (told.head !== undefined) done(new Response(none(told.head.status) ? null : pieces.readable, { status: told.head.status, headers: told.head.headers }));
        else if (told.piece !== undefined) void writer.write(told.piece).catch(() => undefined);
        else if (told.end) void writer.close().catch(() => undefined);
        else void writer.abort(outside("hub")).catch(() => undefined);
      });
      asked.signal.addEventListener("abort", () => {
        leave();
        refuse(asked.signal.reason);
      }, { once: true });
    }, refuse);
  });
}

export async function startHub({ tell = () => undefined, now = Date.now() } = {}) {
  tell("Laying out the made-up house", 0.3);
  globalThis.demoLog = (text) => {
    for (const line of text.split("\n")) if (/"level":(40|50|60)/.test(line) && notes.logs.length < 200) notes.logs.push(line.slice(0, 600));
  };
  Object.assign(process.env, settings);
  for (const folder of folders) fs.mkdirSync(folder, { recursive: true });
  await fillFiles({ now, put, load });
  pretendOutside(await createDemoHouse({ now, load }), inMemory);
  tell("Starting the hub's API", 0.5);
  const hubFetch = globalThis.fetch;
  await import("../../api/dist/server.js");
  tell("Logging in", 0.85);
  const cookies = { phone: { wall_token: null }, wall: { wall_token: tokens.wall } };
  const ask = (asked, to) => {
    const jar = cookies[asked.who] ?? cookies.phone;
    const cookie = Object.entries(jar).filter(([, value]) => value !== null).map(([name, value]) => `${name}=${value}`).join("; ");
    const headers = { host: "hub.home", origin: "https://hub.home", "sec-fetch-site": "same-origin", "x-forwarded-proto": "https", "x-forwarded-for": "192.168.1.101", "user-agent": "demo", cookie, ...asked.headers };
    if (asked.method === "GET" || asked.method === "HEAD") delete headers.origin;
    if (asked.body !== null && asked.body.length > 0) headers["content-length"] = String(asked.body.length);
    const began = performance.now();
    return askServer(servers.at(-1), { method: asked.method, url: asked.path, headers, body: asked.body, from: "172.20.0.2" }, (told) => {
      if (told.head !== undefined) {
        for (const [name, value] of told.head.headers) {
          if (name !== "set-cookie") continue;
          const [, key, kept] = /^([^=]+)=([^;]*)/.exec(value) ?? [];
          if (key !== undefined) jar[key] = kept === "" ? null : decodeURIComponent(kept);
        }
        if (told.head.status >= 500 && notes.errors.length < 200) notes.errors.push(`${asked.method} ${asked.path} ${told.head.status} after ${Math.round(performance.now() - began)} ms`);
      }
      if (told.end && asked.path === "/auth/logout") void login();
      to(told);
    });
  };
  const send = (method, path, body, headers = {}, who = "phone") => new Promise((done) => {
    let status = 0;
    const parts = [];
    ask({ method, path, who, headers, body }, (told) => {
      if (told.head !== undefined) status = told.head.status;
      else if (told.piece !== undefined) parts.push(told.piece);
      else {
        const text = Buffer.concat(parts).toString();
        done({ status, text, body: /^[[{"]/.test(text) ? JSON.parse(text) : text });
      }
    });
  });
  const json = (method, path, body, who = "phone") => send(method, path, body === undefined ? null : Buffer.from(JSON.stringify(body)), body === undefined ? {} : { "content-type": "application/json" }, who);
  const login = () => json("POST", "/auth/login", { token: tokens.hub });
  const first = await login();
  if (first.status >= 300) throw new Error(`the demo couldn't log in: ${first.status} ${first.text}`);
  const show = async (page) => (await json("POST", "/wall/page", { page, by: "words" })).status;
  tell("Waking Jarvis", 0.9);
  const jarvis = await startJarvis({ hubUrl: "http://hub.invalid", token: tokens.jarvis, fetch: hubFetch, maker: "Phil", print: (text) => void (notes.jarvis.length < 100 && notes.jarvis.push(text.slice(0, 300))) });
  await Promise.race([jarvis.ready, new Promise((done) => setTimeout(done, 5_000))]);
  tell("Ready", 1);
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  let question = null;
  const heard = async (id, asks = 0) => {
    for (let turn = 0; turn < 300; turn += 1) {
      const { body } = await json("GET", `/talk/${id}`);
      if (body.state === "asking" && body.asks !== asks) {
        question = { id, asks: body.asks };
        return { text: body.question, taps: ["Yes", "No"] };
      }
      if (body.state === "answered" || body.state === "failed") {
        const offered = (await json("GET", "/talk/answers")).body;
        return { text: body.text ?? (body.state === "answered" ? "Done." : "He couldn't do that one."), taps: offered?.answers ?? [] };
      }
      await pause(100);
    }
    return { text: "He took too long over that one.", taps: [] };
  };
  const say = async (words) => {
    const plain = words.trim().toLowerCase().replace(/[.!]$/, "");
    const asked = question;
    question = null;
    if (asked !== null && /^(yes|yeah|yep|ok|okay|sure|go on|no|nope|cancel)$/.test(plain)) {
      const told = await json("POST", `/talk/${asked.id}/answer`, { yes: !/^(no|nope|cancel)$/.test(plain), asks: asked.asks });
      if (told.status < 300) return await heard(asked.id, asked.asks);
    }
    const offered = (await json("GET", "/talk/answers")).body;
    const tapped = offered?.answers?.find((one) => one.toLowerCase() === plain);
    const sent = tapped === undefined ? await send("POST", "/talk", wordsAsSound(words), { "content-type": "application/octet-stream" }) : await json("POST", "/talk/tap", { key: offered.key, answer: tapped });
    return sent.status < 300 ? await heard(sent.body.id) : { text: sent.body?.error ?? "He didn't catch that.", taps: [] };
  };
  return { ask, json, tokens, show, say };
}
