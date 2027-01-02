import { lineBreaks, unseenCharacters } from "./unseen.js";

export const apiUrl = "http://api:3000";

export type ApiGet = (path: string) => Promise<unknown>;
export type ApiPost = (path: string, body?: Record<string, unknown>) => Promise<unknown>;
export type ApiDelete = (path: string) => Promise<unknown>;

export const mostProblems = 6;
export const mostReplyBytes = 2 * 1024 * 1024;
export const slowWords = "The API didn't answer in time";
export const unreachedWords = "Couldn't reach the API";
export const tooBigWords = `The API's reply was over ${mostReplyBytes / 1024 / 1024} MB, so it wasn't read`;
export const cutShortWords = "The API's reply stopped part way, so it wasn't read";
export const notJsonWords = "The API's reply wasn't JSON, so it wasn't read";

export class ApiReplied extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function oneLine(text: string): string {
  return text.replace(lineBreaks, " ").replace(unseenCharacters, "").replace(/\s+/g, " ").trim().slice(0, 200);
}

async function cappedText(response: Response): Promise<string> {
  const stated = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(stated) && stated > mostReplyBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error(tooBigWords);
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read().catch((error: Error) => {
      throw new Error(error.name === "TimeoutError" ? slowWords : cutShortWords);
    });
    if (done) break;
    bytes += value.byteLength;
    if (bytes > mostReplyBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(tooBigWords);
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

async function cappedJson(response: Response): Promise<unknown> {
  const text = await cappedText(response);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(notJsonWords);
  }
}

function namesIn(value: unknown): string[] {
  const named = (one: unknown): string => {
    const { kind, name } = typeof one === "object" && one !== null ? (one as Record<string, unknown>) : { kind: undefined, name: one };
    return typeof name !== "string" ? "" : oneLine(typeof kind === "string" ? `${kind} ${name}` : name);
  };
  return (Array.isArray(value) ? value : []).slice(0, mostProblems).map(named).filter((one) => one !== "");
}

async function saidWhy(response: Response): Promise<string> {
  const body: unknown = await cappedJson(response).catch(() => null);
  const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const error = fields.error;
  if (typeof error !== "string") return "";
  const text = oneLine(error);
  const problems = Array.isArray(fields.problems) ? fields.problems.filter((one): one is string => typeof one === "string").slice(0, mostProblems).map(oneLine).filter((one) => one !== "") : [];
  if (text === "") return "";
  for (const list of ["projects", "things", "names"]) {
    const names = namesIn(fields[list]);
    if (names.length > 0) problems.push(`${list}: ${names.join(", ")}`);
  }
  return problems.length === 0 ? `: ${text}` : `: ${text} (${problems.join("; ")})`;
}

function createApiRequest(method: "GET" | "POST" | "DELETE", token: string, timeoutMs: number) {
  return async (path: string, body?: Record<string, unknown>): Promise<unknown> => {
    const response = await fetch(`${apiUrl}${path}`, {
      method,
      headers: body === undefined ? { Authorization: `Bearer ${token}` } : { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    }).catch((error: Error) => {
      throw new Error(error.name === "TimeoutError" ? slowWords : unreachedWords);
    });
    if (!response.ok) throw new ApiReplied(response.status, `The API replied ${response.status} to ${path}${await saidWhy(response)}`);
    return cappedJson(response);
  };
}

export function createApiGet(token: string, timeoutMs = 10_000): ApiGet {
  const request = createApiRequest("GET", token, timeoutMs);
  return (path) => request(path);
}

export function createApiPost(token: string, timeoutMs = 10_000): ApiPost {
  return createApiRequest("POST", token, timeoutMs);
}

export function createApiDelete(token: string, timeoutMs = 10_000): ApiDelete {
  const request = createApiRequest("DELETE", token, timeoutMs);
  return (path) => request(path);
}