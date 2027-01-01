import { createServer, type Server } from "node:http";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fixtureFor, labScout, notInLab, type StandinAnswer } from "./fixtures.js";
import { labTargetHeader } from "./fetch.js";

export const standinBodyMost = 1024 * 1024;
export const scoutEveryMs = 5 * 60_000;
export const countsPath = "/_lab/counts";

export type Counts = { answered: Record<string, number>; notInLab: Record<string, number> };

export function answer(method: string, host: string, url: URL, body: string, now: Date): StandinAnswer {
  const fixture = fixtureFor(host);
  if (fixture === null) return notInLab;
  return fixture({ method, host: host.toLowerCase(), path: url.pathname, query: url.searchParams, body }, now);
}

export function serveStandin(options: { now?: () => Date } = {}): { server: Server; counts: Counts } {
  const now = options.now ?? (() => new Date());
  const counts: Counts = { answered: Object.create(null) as Record<string, number>, notInLab: Object.create(null) as Record<string, number> };
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= standinBodyMost) chunks.push(chunk);
    });
    request.on("end", () => {
      const url = URL.parse(request.url ?? "/", "http://lab-standin.invalid");
      const send = (status: number, text: string | Buffer, type: string) => {
        response.writeHead(status, { "content-type": type, "content-length": Buffer.byteLength(text) });
        response.end(request.method === "HEAD" ? undefined : text);
      };
      if (url === null) return send(400, "{}", "application/json");
      if (request.method === "GET" && url.pathname === countsPath) return send(200, JSON.stringify(counts), "application/json");
      if (size > standinBodyMost) return send(413, "{}", "application/json");
      const header = request.headers[labTargetHeader];
      const host = typeof header === "string" && /^[A-Za-z0-9.-]{1,253}$/.test(header) ? header.toLowerCase() : "";
      if (host === "") return send(400, JSON.stringify({ lab: "no target" }), "application/json");
      const reply = answer(request.method ?? "GET", host, url, Buffer.concat(chunks).toString("utf8"), now());
      const tally = reply === notInLab ? counts.notInLab : counts.answered;
      tally[host] = (tally[host] ?? 0) + 1;
      if (reply.bytes !== undefined) return send(reply.status, reply.bytes.data, reply.bytes.type);
      if (reply.text !== undefined) return send(reply.status, reply.text, "text/plain; charset=utf-8");
      send(reply.status, JSON.stringify(reply.body ?? {}), "application/json");
    });
  });
  return { server, counts };
}

export async function writeScout(path: string, now: Date): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const spare = `${path}.new`;
  await writeFile(spare, labScout(now), { mode: 0o644 });
  await rename(spare, path);
}
