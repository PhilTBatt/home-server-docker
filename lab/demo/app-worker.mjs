import { home, pageHeaders } from "demo-headers";

const waitMs = 60_000;
const heads = (path) => pageHeaders.own[path] ?? pageHeaders.all;
const plain = (status, words) => new Response(words, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
const nothing = (status) => [204, 205, 304].includes(status);

self.addEventListener("install", () => void self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function file(request, path) {
  const given = await fetch(path.endsWith(".html") || path !== new URL(request.url).pathname ? path : request, { credentials: "omit" });
  const headers = new Headers(given.headers);
  for (const [name, value] of Object.entries(heads(path))) headers.set(name, value);
  headers.delete("server-timing");
  if (given.type === "opaqueredirect" || given.status === 0) return given;
  return new Response(nothing(given.status) ? null : given.body, { status: given.status, statusText: given.statusText, headers });
}

async function hubAnswer(event, url) {
  const { request } = event;
  const body = ["GET", "HEAD"].includes(request.method) ? null : await request.arrayBuffer();
  const from = event.clientId === "" ? undefined : await self.clients.get(event.clientId);
  const page = from === undefined ? "/" : new URL(from.url).pathname;
  const shells = (await self.clients.matchAll({ type: "window" })).filter((one) => one.frameType === "top-level" && ["/", "/index.html"].includes(new URL(one.url).pathname));
  if (shells.length === 0) return plain(503, "The demo's front page is shut, and the hub runs in it");
  const asked = { method: request.method, path: `${url.pathname.slice(4) || "/"}${url.search}`, headers: Object.fromEntries([...request.headers].filter(([name]) => !["cookie", "host", "origin"].includes(name))), body, who: page.startsWith("/wall") || page.startsWith("/robots-wall") ? "wall" : "phone" };
  return await new Promise((done) => {
    const ports = shells.map(() => new MessageChannel());
    let pieces = null;
    const gone = () => ports.forEach(({ port1 }) => port1.postMessage("gone"));
    const timer = setTimeout(() => (gone(), done(plain(504, "The hub took too long"))), waitMs * 2);
    ports.forEach(({ port1, port2 }, index) => {
      port1.onmessage = ({ data }) => {
        if (data.head !== undefined) {
          clearTimeout(timer);
          const stream = new ReadableStream({ start: (control) => void (pieces = control), cancel: gone });
          done(new Response(nothing(data.head.status) ? null : stream, { status: data.head.status, headers: [...data.head.headers.filter(([name]) => name !== "set-cookie" && name !== "content-length"), ...Object.entries(heads("/api"))] }));
        } else if (data.piece !== undefined) pieces?.enqueue(new Uint8Array(data.piece));
        else {
          clearTimeout(timer);
          try {
            if (data.end) pieces?.close();
            else pieces?.error(new TypeError("cut off"));
          } catch {}
          done(Response.error());
          port1.close();
        }
      };
      shells[index].postMessage({ demo: asked }, [port2]);
    });
    request.signal.addEventListener("abort", gone);
  });
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return void event.respondWith(hubAnswer(event, url));
  if (event.request.mode === "navigate" && ["/", "/index.html"].includes(url.pathname) && event.request.destination !== "document") return void event.respondWith(file(event.request, home));
  event.respondWith(file(event.request, url.pathname));
});
