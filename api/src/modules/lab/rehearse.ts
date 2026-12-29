import { createServer, request as forward, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { basename, extname, resolve, sep } from "node:path";
import { readLabStandin } from "./settings.js";

export const rehearsePort = 8090;
export const rehearseCountsPath = "/_rehearse/counts";

export type HubPolicy = { headers: Record<string, string>; hidden: string[] };
export type RehearseCounts = { pages: number; missing: number; api: number; apiErrors: number; apiFailed: number };
export type RehearseOptions = { root: string; policy: HubPolicy; tokens: { hub: string; wall: string }; apiPort: number };

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

type Block = { address: string; lines: string[] };

function blocksOf(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let depth = 0;
  let current: Block | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const opens = line.endsWith("{");
    const closes = line === "}";
    if (depth === 0 && opens) {
      current = { address: line.slice(0, -1).trim(), lines: [] };
      blocks.push(current);
    } else if (current !== null && !(depth === 1 && closes)) {
      current.lines.push(line);
    }
    if (opens) depth += 1;
    if (closes) depth = Math.max(0, depth - 1);
    if (depth === 0) current = null;
  }
  return blocks;
}

function unquote(text: string): string {
  const trimmed = text.trim();
  return trimmed.length >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"") ? trimmed.slice(1, -1) : trimmed;
}

export function hubPolicy(caddyfile: string): HubPolicy | null {
  const site = blocksOf(caddyfile.split("\n")).find((block) => block.lines.some((line) => /^root \* \/srv\/hub$/.test(line)));
  if (site === undefined) return null;
  const headers: Record<string, string> = {};
  const hidden: string[] = [];
  let inHeader = false;
  for (const line of site.lines) {
    if (line === "header {") {
      inHeader = true;
      continue;
    }
    if (inHeader && line === "}") {
      inHeader = false;
      continue;
    }
    if (inHeader) {
      const match = /^([A-Za-z][A-Za-z0-9-]*)\s+(.+)$/.exec(line);
      if (match !== null) headers[match[1]] = unquote(match[2]);
      continue;
    }
    const hide = /^hide\s+(.+)$/.exec(line);
    if (hide !== null) hidden.push(...hide[1].split(/\s+/).filter((name) => name !== ""));
    const handled = /^handle\s+\/([A-Za-z0-9._-]+)\s*\{$/.exec(line);
    if (handled !== null) hidden.push(handled[1]);
  }
  const policy = headers["Content-Security-Policy"];
  if (policy === undefined || !/(^|;\s*)default-src /.test(policy) || !/(^|;\s*)script-src /.test(policy)) return null;
  return { headers, hidden: [...new Set(hidden)] };
}

export function rehearsalRefusal(env: Record<string, string | undefined>): string | null {
  if (env.LAB !== "on") return "LAB is not on";
  const standin = env.LAB_STANDIN ?? "";
  if (standin === "" || readLabStandin(standin) === null) return "LAB_STANDIN is not the stand-in's own address";
  if ((env.API_TOKEN ?? "").length < 32) return "API_TOKEN is missing or short";
  if ((env.WALL_TOKEN ?? "") === "") return "WALL_TOKEN is missing";
  return null;
}

export async function hubFile(root: string, urlPath: string, hidden: string[]): Promise<string | null> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.split("/").some((part) => part === ".." || part === ".")) return null;
  const wanted = decoded.endsWith("/") ? `${decoded}index.html` : decoded;
  if (hidden.includes(basename(wanted))) return null;
  const top = await realpath(root);
  const asked = resolve(top, `.${wanted}`);
  if (asked !== top && !asked.startsWith(top + sep)) return null;
  try {
    const real = await realpath(asked);
    if (!real.startsWith(top + sep)) return null;
    const info = await stat(real);
    if (info.isDirectory()) return await hubFile(root, `${wanted}/`, hidden);
    return info.isFile() ? real : null;
  } catch {
    return null;
  }
}

function authFor(request: IncomingMessage, path: string, tokens: { hub: string; wall: string }): string | null {
  if (request.headers.authorization !== undefined) return null;
  const cookie = request.headers.cookie ?? "";
  if (/(^|;\s*)(hub_token|wall_token)=/.test(cookie)) return null;
  return `Bearer ${path === "/wall" || path.startsWith("/wall/") ? tokens.wall : tokens.hub}`;
}

export function serveRehearsal(options: RehearseOptions): { server: Server; counts: RehearseCounts } {
  const counts: RehearseCounts = { pages: 0, missing: 0, api: 0, apiErrors: 0, apiFailed: 0 };
  const headers = options.policy.headers;
  const send = (response: ServerResponse, status: number, body: string | Buffer, type: string, head: boolean) => {
    response.writeHead(status, { ...headers, "content-type": type, "content-length": Buffer.byteLength(body), "cache-control": "no-store" });
    response.end(head ? undefined : body);
  };
  const server = createServer((request, response) => {
    const url = URL.parse(request.url ?? "/", "http://rehearse.invalid");
    if (url === null) return send(response, 400, "", "text/plain; charset=utf-8", false);
    const method = request.method ?? "GET";
    if (method === "GET" && url.pathname === rehearseCountsPath) return send(response, 200, JSON.stringify(counts), "application/json", false);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      counts.api += 1;
      const path = url.pathname.slice(4) || "/";
      const outHeaders: Record<string, string | string[]> = {};
      for (const [name, value] of Object.entries(request.headers)) {
        if (value === undefined || name === "host" || name === "connection") continue;
        outHeaders[name] = value;
      }
      const auth = authFor(request, path, options.tokens);
      if (auth !== null) outHeaders.authorization = auth;
      const upstream = forward({ host: "127.0.0.1", port: options.apiPort, method, path: `${path}${url.search}`, headers: outHeaders }, (answer) => {
        const status = answer.statusCode ?? 502;
        if (status >= 400) counts.apiErrors += 1;
        const back: Record<string, string | string[]> = { ...headers };
        for (const [name, value] of Object.entries(answer.headers)) {
          if (value !== undefined && name !== "connection") back[name] = value;
        }
        response.writeHead(status, back);
        answer.pipe(response);
      });
      response.on("close", () => {
        if (!response.writableFinished) upstream.destroy();
      });
      upstream.on("error", () => {
        if (response.destroyed) return;
        counts.apiFailed += 1;
        if (!response.headersSent) send(response, 502, "{}", "application/json", false);
        else response.destroy();
      });
      request.pipe(upstream);
      return;
    }
    if (method !== "GET" && method !== "HEAD") return send(response, 405, "", "text/plain; charset=utf-8", false);
    void (async () => {
      const file = await hubFile(options.root, url.pathname, options.policy.hidden);
      if (file === null) {
        counts.missing += 1;
        return send(response, 404, "", "text/plain; charset=utf-8", method === "HEAD");
      }
      counts.pages += 1;
      const body = await readFile(file);
      send(response, 200, body, types[extname(file).toLowerCase()] ?? "application/octet-stream", method === "HEAD");
    })().catch(() => {
      if (!response.headersSent) send(response, 500, "", "text/plain; charset=utf-8", false);
    });
  });
  return { server, counts };
}
