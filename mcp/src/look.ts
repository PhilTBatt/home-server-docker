import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { judge } from "./look-door.js";
import { buildNotes, createNoteDrop, mostNoteBody } from "./look-notes.js";
import { buildLook } from "./look-tools.js";

export const mostBody = 64 * 1024;

export type LookOptions = { folder: string; keyFile: string; notesFolder?: string; notesKeyFile?: string; log?: (line: string) => void; now?: () => number; tellEveryMs?: number };

const iso = (ms: number): string => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

function readKey(path: string): string {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
}

async function readBody(request: IncomingMessage, most: number): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > most) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

function refuse(response: ServerResponse, status: number, headers: Record<string, string> = {}): void {
  response.writeHead(status, { "content-length": "0", connection: "close", ...headers }).end();
}

export function createLook(options: LookOptions): Server {
  const log = options.log ?? ((line: string) => void process.stdout.write(`${line}\n`));
  const now = options.now ?? Date.now;
  const since = iso(now());
  const refused = { address: 0, key: 0, nowhere: 0 };
  let asked = 0;
  let last = "never";
  let waiting: NodeJS.Timeout | undefined;
  let news = false;
  const tell = () => {
    news = false;
    log(`Since ${since}: asked ${asked}, last ${last}, refused ${refused.address} by address, ${refused.key} by key, ${refused.nowhere} for another path.`);
    waiting = setTimeout(() => {
      waiting = undefined;
      if (news) tell();
    }, options.tellEveryMs ?? 60_000).unref();
  };
  const counted = () => {
    news = true;
    if (waiting === undefined) tell();
  };
  const heard = (tool: string) => {
    asked += 1;
    last = `${tool} at ${iso(now())}`;
    clearTimeout(waiting);
    tell();
  };
  const page = { path: "/mcp", keyFile: options.keyFile, most: mostBody, handler: createMcpHandler(() => buildLook(options.folder, heard), { maxSubscriptions: 1, maxRequestBodySize: mostBody, onerror: () => undefined }) };
  const drop = options.notesFolder === undefined ? undefined : createNoteDrop(options.notesFolder, now);
  const notes = drop === undefined || options.notesKeyFile === undefined ? undefined : { path: "/notes", keyFile: options.notesKeyFile, most: mostNoteBody, handler: createMcpHandler(() => buildNotes(drop, heard), { maxSubscriptions: 1, maxRequestBodySize: mostNoteBody, onerror: () => undefined }) };
  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const from = request.headers["x-forwarded-for"];
    const door = notes !== undefined && request.url === notes.path && readKey(notes.keyFile) !== "" ? notes : page;
    const verdict = judge({ path: request.url ?? "", from, authorization: request.headers.authorization }, () => readKey(door.keyFile), door.path);
    if (verdict !== "in") {
      if (from !== undefined) {
        refused[verdict] += 1;
        counted();
      }
      return verdict === "key" ? refuse(response, 401, { "www-authenticate": "Bearer" }) : refuse(response, 404);
    }
    if (request.method !== "POST") return refuse(response, 405, { allow: "POST" });
    const body = await readBody(request, door.most);
    if (body === null) return refuse(response, 413);
    const headers = new Headers();
    for (const name of ["accept", "content-type", "mcp-protocol-version", "mcp-method", "mcp-name"]) {
      const value = request.headers[name];
      if (typeof value === "string") headers.set(name, value);
    }
    const gone = new AbortController();
    response.once("close", () => gone.abort());
    const reply = await door.handler.fetch(new Request(`http://look${door.path}`, { method: "POST", headers, body: new Uint8Array(body), signal: gone.signal }));
    response.writeHead(reply.status, { ...Object.fromEntries(reply.headers), "cache-control": "no-store" });
    if (reply.body !== null) for await (const part of reply.body) response.write(part);
    response.end();
  };
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000, maxHeaderSize: 8 * 1024 }, (request, response) => {
    answer(request, response).catch(() => {
      if (response.headersSent) response.destroy();
      else refuse(response, 500);
    });
  });
  server.maxConnections = 64;
  server.once("listening", tell);
  server.once("close", () => {
    clearTimeout(waiting);
    if (news) tell();
  });
  return server;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createLook({ folder: "/look/shown", keyFile: "/look/key/sha256", notesFolder: "/look/notes", notesKeyFile: "/look/key/notes-sha256" });
  server.listen(8080, () => process.stdout.write("Ready for Claude.\n"));
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
}
