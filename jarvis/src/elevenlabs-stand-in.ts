import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { elevenModels } from "./elevenlabs.js";
import { onlineVoiceRate } from "./online-voice.js";

export const elevenFaults = ["slow start", "stalls", "drips", "dropped", "ends early", "bad key", "bad key, old shape", "no permission", "no permission, old shape", "no credits", "no credits, old shape", "too many at once", "too many at once, old shape", "too many a minute", "busy", "no such voice", "no such model", "model can't speak", "bad fields", "broken", "redirect", "json", "mp3", "phone sound"] as const;
export type ElevenFault = (typeof elevenFaults)[number];

export type SeenSpeech = { url: string; key: string | null; headers: string[]; body: string; fields: Record<string, unknown>; fault: ElevenFault | null; closed: boolean };

export type StandInEleven = {
  url: string;
  key: string;
  seen: SeenSpeech[];
  lists: string[];
  elsewhere: number;
  next(...faults: (ElevenFault | null)[]): void;
  always(fault: ElevenFault | null): void;
  charging(times: number): void;
  voices: Record<string, unknown>[];
  close(): Promise<void>;
};

export type StandInPace = { firstMs: number; timesSpeaking: number };

export const standInMadeVoice = "madeVoice0000000001";
export const standInOtherVoice = "otherVoice000000002";
export const standInOldVoice = "oldDefault000000003";
export const msPerCharacter = 60;

export function standInSound(text: string, voice: string): Uint8Array {
  const samples = Math.max(4_800, Math.round((text.length * msPerCharacter * onlineVoiceRate) / 1000));
  const seed = [...`${voice}:${text}`].reduce((sum, letter) => (sum * 31 + (letter.codePointAt(0) ?? 0)) % 997, 7);
  const sound = new DataView(new ArrayBuffer(samples * 2));
  for (let at = 0; at < samples; at++) sound.setInt16(at * 2, at < 8 ? 0 : ((seed + at * 13) % 1_801) - 900, true);
  return new Uint8Array(sound.buffer);
}

const modelFaults: readonly (ElevenFault | null)[] = ["no such model", "model can't speak"];

const refusals: Partial<Record<ElevenFault, [number, unknown]>> = {
  "bad key": [401, { detail: { type: "authentication_error", code: "invalid_api_key", message: "KEY_ECHO", status: "invalid_api_key", request_id: "r" } }],
  "bad key, old shape": [401, { detail: { status: "invalid_api_key", message: "KEY_ECHO" } }],
  "no permission": [403, { detail: { type: "authorization_error", code: "insufficient_permissions", message: "KEY_ECHO", status: "insufficient_permissions" } }],
  "no permission, old shape": [401, { detail: { status: "missing_permissions", message: "KEY_ECHO" } }],
  "no credits": [402, { detail: { type: "payment_required", code: "insufficient_credits", message: "KEY_ECHO", status: "insufficient_credits" } }],
  "no credits, old shape": [401, { detail: { status: "quota_exceeded", message: "KEY_ECHO" } }],
  "too many at once": [429, { detail: { type: "rate_limit_error", code: "concurrent_limit_exceeded", message: "KEY_ECHO", status: "concurrent_limit_exceeded" } }],
  "too many at once, old shape": [429, { detail: { status: "too_many_concurrent_requests", message: "KEY_ECHO" } }],
  "too many a minute": [429, { detail: { type: "rate_limit_error", code: "rate_limit_exceeded", message: "KEY_ECHO", status: "rate_limit_exceeded" } }],
  busy: [429, { detail: { type: "rate_limit_error", code: "system_busy", message: "KEY_ECHO", status: "system_busy" } }],
  "no such voice": [404, { detail: { type: "not_found", code: "voice_not_found", message: "KEY_ECHO", status: "voice_not_found", param: "voice_id" } }],
  "no such model": [400, { detail: { type: "validation_error", code: "unsupported_model", message: "KEY_ECHO", status: "unsupported_model" } }],
  "model can't speak": [400, { detail: { status: "model_can_not_do_text_to_speech", message: "KEY_ECHO" } }],
  "bad fields": [422, { detail: [{ loc: ["body", "text"], msg: "KEY_ECHO", type: "value_error" }] }],
};

function pagesOf(): Record<string, unknown>[] {
  return [
    { voice_id: standInOldVoice, name: "Old default", category: "premade", preview_url: "https://previews.example/old.mp3" },
    { voice_id: standInOtherVoice, name: "  Second\u202e\u0007  voice  ", category: "professional", labels: { accent: "British", gender: "male" }, preview_url: "https://previews.example/other.mp3", description: "Bright" },
    { voice_id: standInMadeVoice, name: "The house voice", category: "generated", description: "A dry, unhurried voice", settings: { stability: 0.5 } },
    { voice_id: "not a voice id", name: "Odd", category: "generated" },
  ];
}

function bodyOf(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => (body += chunk));
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function fieldsOf(body: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function startStandInEleven(options: { pace?: StandInPace; slowMs?: number } = {}): Promise<StandInEleven> {
  const key = `stand-in-${randomUUID()}`;
  const seen: SeenSpeech[] = [];
  const lists: string[] = [];
  const queued: (ElevenFault | null)[] = [];
  const voices = pagesOf();
  let usual: ElevenFault | null = null;
  let elsewhere = 0;
  let times = 1;

  const json = (response: ServerResponse, status: number, fields: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(fields).replaceAll("KEY_ECHO", `you sent ${key}`));
  };

  async function paced(response: ServerResponse, sound: Uint8Array, pace: StandInPace): Promise<void> {
    const since = performance.now();
    let sent = 0;
    while (sent < sound.length && !response.destroyed) {
      const due = performance.now() - since;
      const upTo = Math.min(sound.length, Math.floor((due * pace.timesSpeaking * onlineVoiceRate * 2) / 1000) + 4_801);
      if (upTo > sent) response.write(sound.subarray(sent, upTo));
      sent = Math.max(sent, upTo);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    response.end();
  }

  async function speech(request: IncomingMessage, response: ServerResponse, url: URL, id: string): Promise<void> {
    const body = await bodyOf(request);
    const fault = queued.length > 0 ? (queued.shift() ?? null) : usual;
    const fields = fieldsOf(body);
    const one: SeenSpeech = { url: `${url.pathname}${url.search}`, key: typeof request.headers["xi-api-key"] === "string" ? request.headers["xi-api-key"] : null, headers: Object.keys(request.headers).sort(), body, fields, fault, closed: false };
    seen.push(one);
    response.on("close", () => (one.closed = !response.writableFinished));
    const refusal = fault === null || (modelFaults.includes(fault) && fields.model_id !== elevenModels.first) ? undefined : refusals[fault];
    if (one.key !== key) return json(response, 401, refusals["bad key"]?.[1]);
    if (refusal !== undefined) return json(response, refusal[0], refusal[1]);
    if (!voices.some((voice) => voice.voice_id === id)) return json(response, 404, refusals["no such voice"]?.[1]);
    if (typeof fields.text !== "string" || fields.text === "") return json(response, 422, refusals["bad fields"]?.[1]);
    if (fault === "json") return json(response, 200, { detail: "KEY_ECHO" });
    if (fault === "broken") return void response.writeHead(500, { "content-type": "text/html" }).end(`<html><body>Something went wrong for ${key}</body></html>`);
    if (fault === "redirect") return void response.writeHead(302, { location: "/elsewhere" }).end();
    if (fault === "slow start") await new Promise((resolve) => setTimeout(resolve, options.slowMs ?? 2_000).unref());
    else if (options.pace !== undefined) await new Promise((resolve) => setTimeout(resolve, options.pace?.firstMs));
    if (response.destroyed) return;
    response.writeHead(200, { "content-type": fault === "mp3" ? "audio/mpeg" : fault === "phone sound" ? "audio/basic" : "audio/pcm", "request-id": randomUUID(), "character-cost": String(fields.text.length * times), "current-concurrent-requests": "1", "maximum-concurrent-requests": "6" });
    const sound = standInSound(fields.text, id);
    if (options.pace !== undefined && fault === null) return paced(response, sound, options.pace);
    if (fault === "mp3") return void response.end(Buffer.concat([Buffer.from("ID3\u0004\u0000\u0000", "latin1"), sound]));
    const half = Math.floor(sound.length / 4) * 2 + 1;
    if (fault === "ends early") return void response.end(sound.subarray(0, 480));
    if (fault === "drips") {
      for (let at = 0; at < sound.length && !response.destroyed; at += 401) {
        response.write(sound.subarray(at, at + 401));
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      return void response.end();
    }
    response.write(sound.subarray(0, 1_001));
    await new Promise((resolve) => setTimeout(resolve, 2));
    response.write(sound.subarray(1_001, half));
    if (fault === "stalls") return;
    await new Promise((resolve) => setTimeout(resolve, 2));
    if (fault === "dropped") return void response.destroy();
    response.end(sound.subarray(half));
  }

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in.invalid");
    const spoken = /^\/v1\/text-to-speech\/([^/]+)\/stream$/.exec(url.pathname);
    if (url.pathname === "/elsewhere") {
      elsewhere++;
      return json(response, 200, {});
    }
    if (request.method === "POST" && spoken !== null) return void speech(request, response, url, decodeURIComponent(spoken[1])).catch(() => response.destroy());
    if (request.headers["xi-api-key"] !== key) return json(response, 401, refusals["bad key"]?.[1]);
    if (url.pathname === "/v2/voices") {
      lists.push(url.search);
      const later = url.searchParams.get("next_page_token") === "page two";
      return json(response, 200, later ? { voices: voices.slice(2), has_more: false, next_page_token: null } : { voices: voices.slice(0, 2), has_more: true, next_page_token: "page two" });
    }
    if (url.pathname === "/v1/user/subscription") return json(response, 200, { tier: "starter", character_count: 1_000, character_limit: 30_000, status: "active", next_character_count_reset_unix: null, max_credit_limit_extension: 0 });
    json(response, 404, { detail: { status: "not_found" } });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    key,
    seen,
    lists,
    get elsewhere() {
      return elsewhere;
    },
    next: (...faults) => void queued.push(...faults),
    always: (fault) => void (usual = fault),
    charging: (how) => void (times = how),
    voices,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
