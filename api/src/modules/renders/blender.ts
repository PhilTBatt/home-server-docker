import { request as httpRequest } from "node:http";
import { Readable } from "node:stream";

export const blenderUrl = "http://blender:8080";
export const renderKinds = ["still", "turn"] as const;
export type RenderKind = (typeof renderKinds)[number];
export const renderFrames: Readonly<Record<RenderKind, number>> = { still: 1, turn: 72 };
export const renderWaitMs: Readonly<Record<RenderKind, number>> = { still: 7 * 60_000, turn: 32 * 60_000 };
export const mostRenderBytes: Readonly<Record<RenderKind, number>> = { still: 8 * 1024 * 1024, turn: 60 * 1024 * 1024 };
export const renderTypes: Readonly<Record<RenderKind, string>> = { still: "image/jpeg", turn: "video/mp4" };
export const mostModelBytes = 40 * 1024 * 1024;
export const mostTextBytes = 64 * 1024 * 1024;
export const mostModelTriangles = 600_000;
export const lookMs = 2_000;
export const mostReplyBytes = 16 * 1024;

export const blenderFailures = ["not running", "busy", "no room", "too big", "bad model", "too detailed", "too slow", "render failed", "cut off"] as const;
export type BlenderFailure = (typeof blenderFailures)[number];
export type ModelBody = { data: Buffer | Readable; bytes: number };
export type Rendered = { data: Buffer } | { failed: BlenderFailure };
export type Progress = { busy: boolean; done: number; of: number };
export type Blender = {
  render(kind: RenderKind, model: ModelBody, colour: string, signal: AbortSignal): Promise<Rendered>;
  progress(): Promise<Progress | null>;
  running(): Promise<boolean>;
};
export type AskInit = { method: "GET" | "POST"; body?: ModelBody; signal: AbortSignal };
export type Answer = { status: number; type: string; body: AsyncIterable<Uint8Array> };
export type Ask = (path: string, init: AskInit) => Promise<Answer>;

const neverThere = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT"]);

function bodyHeaders(body: ModelBody | undefined): Record<string, string> {
  return body === undefined ? {} : { "content-type": "application/octet-stream", "content-length": String(body.bytes) };
}

export function askOverHttp(url: string): Ask {
  return (path, { method, body, signal }) =>
    new Promise((resolve, reject) => {
      const sent = httpRequest(`${url}${path}`, { method, headers: bodyHeaders(body), agent: false, signal }, (reply) => resolve({ status: reply.statusCode ?? 0, type: reply.headers["content-type"] ?? "", body: reply }));
      sent.on("socket", (socket) => socket.setKeepAlive(true, 60_000));
      sent.on("error", reject);
      if (body === undefined) return void sent.end();
      if (Buffer.isBuffer(body.data)) return void sent.end(body.data);
      const from = body.data;
      from.once("error", (error) => sent.destroy(error));
      sent.once("close", () => from.destroy());
      from.pipe(sent);
    });
}

export function askByFetch(fetcher: typeof fetch, url: string): Ask {
  return async (path, { method, body, signal }) => {
    const data = body === undefined ? undefined : Buffer.isBuffer(body.data) ? body.data : await gathered(body.data, mostModelBytes);
    const reply = await fetcher(`${url}${path}`, { method, headers: bodyHeaders(body), ...(data === undefined || data === null ? {} : { body: new Uint8Array(data) }), redirect: "error", signal });
    return { status: reply.status, type: reply.headers.get("content-type") ?? "", body: (reply.body ?? Readable.from([])) as unknown as AsyncIterable<Uint8Array> };
  };
}

async function gathered(body: AsyncIterable<Uint8Array>, most: number): Promise<Buffer | null> {
  const pieces: Buffer[] = [];
  let held = 0;
  for await (const piece of body) {
    held += piece.length;
    if (held > most) return null;
    pieces.push(Buffer.from(piece));
  }
  return Buffer.concat(pieces);
}

async function fieldsOf(body: AsyncIterable<Uint8Array>): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse((await gathered(body, mostReplyBytes))?.toString("utf8") ?? "");
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function codeOf(error: unknown): string {
  const { code, cause } = (error ?? {}) as { code?: unknown; cause?: { code?: unknown } };
  return String(code !== undefined && code !== 20 ? code : (cause?.code ?? ""));
}

export function isPicture(kind: RenderKind, type: string, data: Buffer): boolean {
  if (type.split(";")[0]?.trim().toLowerCase() !== renderTypes[kind]) return false;
  return kind === "still" ? data.length > 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff : data.length > 12 && data.toString("latin1", 4, 8) === "ftyp";
}

function failureOf(status: number, error: unknown): BlenderFailure {
  if (status === 429) return "busy";
  if (status === 503) return "no room";
  if (status === 413) return "too big";
  if (status === 422) return blenderFailures.find((one) => one === error && ["bad model", "too detailed", "too slow"].includes(one)) ?? "render failed";
  return status === 400 || status === 500 ? "render failed" : "not running";
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1000;

export function createBlender(options: { url?: string; ask?: Ask; waitMs?: Readonly<Record<RenderKind, number>>; lookMs?: number } = {}): Blender {
  const ask = options.ask ?? askOverHttp(options.url ?? blenderUrl);
  const waits = options.waitMs ?? renderWaitMs;
  const look = async (path: string): Promise<Record<string, unknown> | null> => {
    try {
      const reply = await ask(path, { method: "GET", signal: AbortSignal.timeout(options.lookMs ?? lookMs) });
      const fields = await fieldsOf(reply.body);
      return reply.status === 200 ? fields : null;
    } catch {
      return null;
    }
  };
  return {
    async render(kind, model, colour, signal) {
      const limit = AbortSignal.timeout(waits[kind]);
      try {
        const reply = await ask(`/render?${new URLSearchParams({ kind, colour: colour.replace("#", "") })}`, { method: "POST", body: model, signal: AbortSignal.any([signal, limit]) });
        if (reply.status !== 200) return { failed: failureOf(reply.status, (await fieldsOf(reply.body)).error) };
        const data = await gathered(reply.body, mostRenderBytes[kind]);
        return data !== null && isPicture(kind, reply.type, data) ? { data } : { failed: "render failed" };
      } catch (error) {
        return { failed: limit.aborted ? "too slow" : neverThere.has(codeOf(error)) ? "not running" : "cut off" };
      }
    },
    async progress() {
      const fields = await look("/progress");
      return fields !== null && typeof fields.busy === "boolean" && isCount(fields.done) && isCount(fields.of) ? { busy: fields.busy, done: fields.done, of: fields.of } : null;
    },
    running: async () => (await look("/health"))?.ok === true,
  };
}
