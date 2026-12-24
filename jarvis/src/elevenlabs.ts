import { mostOnlineVoices, onlineVoiceIdPattern, onlineVoiceRate, OnlineVoiceProblem, refusalCodePattern, type OnlineTrouble, type OnlineVoice } from "./online-voice.js";
import { unlessCalledOff } from "./speech.js";

export const elevenName = "ElevenLabs";
export const elevenUrl = "https://api.elevenlabs.io";
export const elevenModels = { first: "eleven_v4_turbo", next: "eleven_flash_v2_5" } as const;
export type ElevenModel = (typeof elevenModels)[keyof typeof elevenModels];
export const elevenFormat = "pcm_24000";
export const similarity = 0.75;

export type ElevenLimits = { startMs: number; gapMs: number; wholeMs: number };
export const speakLimits: ElevenLimits = { startMs: 1_200, gapMs: 1_500, wholeMs: 10_000 };
export const sampleLimits: ElevenLimits = { startMs: 4_000, gapMs: 2_500, wholeMs: 11_000 };
export const listMs = 8_000;
export const listPages = 2;
export const listPageSize = 100;

export const spokenLeast = { msPerLetter: 45, lettersFree: 6 } as const;
export const keptLeast = { msPerLetter: 55, lettersFree: 3 } as const;
export const mostTimesTheirCost = 20;
export const mostSoundSeconds = 120;
export const mostRefusalBytes = 16_384;
export const mostListBytes = 4_000_000;
export const voiceNameMost = 40;
export const voiceAboutMost = 80;
export const namelessVoice = "A voice with no name";

export const elevenProblems: Record<Exclude<OnlineTrouble, "limit" | "no-voice">, string> = {
  key: "ElevenLabs turned down the key in JARVIS_ELEVENLABS_KEY, or the key isn't allowed to do this",
  plan: "The ElevenLabs plan, or the key's own limit, has run out",
  "voice-gone": "ElevenLabs doesn't have that voice any more, or won't let this account use it",
  away: "ElevenLabs didn't answer properly",
};

type ElevenTrouble = keyof typeof elevenProblems;

export class ElevenProblem extends OnlineVoiceProblem {
  readonly unused: boolean;
  constructor(trouble: ElevenTrouble, unused = false, code: string | null = null) {
    super(trouble, elevenProblems[trouble], code);
    this.unused = unused;
  }
}

export type ElevenVoice = { id: string; steady: number };

export type ElevenLabs = {
  model(): ElevenModel;
  moved(): { code: string | null } | null;
  sound(text: string, voice: ElevenVoice, signal: AbortSignal, started?: () => void, limits?: ElevenLimits, charged?: (characters: number) => void): Promise<Uint8Array>;
  voices(signal: AbortSignal): Promise<OnlineVoice[]>;
};

const keyCodes = ["invalid_api_key", "missing_api_key", "missing_permissions", "insufficient_permissions"];
const planCodes = ["insufficient_credits", "quota_exceeded", "payment_required", "payment_issue"];
const lesserPlanCodes = ["subscription_required", "feature_not_available"];
const voiceCodes = ["voice_not_found", "voice_access_denied", "invalid_voice_id"];
const modelCodes = ["unsupported_model", "model_not_found", "model_access_denied"];
const maybeModel = [400, 403, 404, 422];
const unsentCodes = ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function codeIn(body: unknown): string | null {
  const detail = isObject(body) ? body.detail : undefined;
  const fields = Array.isArray(detail) ? detail.find(isObject) : isObject(detail) ? detail : undefined;
  if (fields === undefined) return null;
  const code = typeof fields.code === "string" ? fields.code : fields.status;
  return typeof code === "string" ? code : null;
}

export type ElevenRefusal = { trouble: ElevenTrouble; model: boolean; code: string | null };

export function codeShown(code: string | null, key = ""): string | null {
  return code !== null && refusalCodePattern.test(code) && (key === "" || !(key.includes(code) || code.includes(key))) ? code : null;
}

export function refusalOf(status: number, text: string, key = ""): ElevenRefusal {
  const body = parsed(text);
  const said = codeIn(body);
  const code = codeShown(said, key);
  const told = (trouble: ElevenTrouble, model = false) => ({ trouble, model, code });
  const model = isObject(body) && maybeModel.includes(status);
  if (said !== null) {
    if (modelCodes.includes(said) || (/model/.test(said) && model)) return told("away", true);
    if (keyCodes.includes(said)) return told("key");
    if (planCodes.includes(said) || /quota|credit|payment|billing/.test(said)) return told("plan");
    if (lesserPlanCodes.includes(said)) return told("plan", model);
    if (voiceCodes.includes(said)) return told("voice-gone");
  }
  if (status === 401) return told("key");
  if (status === 402) return told("plan");
  if (isObject(body) && status === 403) return told("key", model);
  if (isObject(body) && status === 404) return told("voice-gone", model);
  return told("away", model);
}

export function speechBody(text: string, model: ElevenModel, steady: number): string {
  return JSON.stringify({ text, model_id: model, voice_settings: { stability: steady / 100, similarity_boost: similarity }, apply_text_normalization: model === elevenModels.next ? "on" : "auto" });
}

export function looksLikeText(sound: Uint8Array): boolean {
  return sound.length > 0 && sound.subarray(0, 64).every((byte) => (byte >= 0x20 && byte <= 0x7e) || byte === 0x09 || byte === 0x0a || byte === 0x0d);
}

const headers = ["ID3", "RIFF", "OggS", "fLaC"];
const otherSound = /^(?:text\/|application\/(?:json|xml|ogg)|audio\/(?:basic|ulaw|x-mulaw|mulaw|pcmu|alaw|x-alaw|pcma|opus|ogg|webm|aac|flac)\b)/i;

export function isOtherType(type: string | null): boolean {
  return type !== null && otherSound.test(type.trim());
}

export function hasHeader(sound: Uint8Array): boolean {
  const start = String.fromCharCode(...sound.subarray(0, 4));
  return headers.some((header) => start.startsWith(header)) || (sound.length > 2 && sound[0] === 0xff && (sound[1] & 0xe6) === 0xe2 && (sound[2] & 0xf0) !== 0xf0 && (sound[2] & 0xf0) !== 0 && (sound[2] & 0x0c) !== 0x0c);
}

export function leastBytes(text: string, least: { msPerLetter: number; lettersFree: number } = spokenLeast): number {
  const letters = Math.max(0, [...text.matchAll(/\p{L}/gu)].length - least.lettersFree);
  return Math.floor((letters * least.msPerLetter * onlineVoiceRate) / 1000) * 2;
}

export function wholeEnoughToKeep(text: string, sound: Uint8Array): boolean {
  return sound.length >= leastBytes(text, keptLeast);
}

export function costTold(header: string | null, characters: number): number | null {
  if (header === null || !/^\d{1,7}$/.test(header.trim())) return null;
  const cost = Number(header);
  return cost > 0 && cost <= characters * mostTimesTheirCost ? cost : null;
}

function joined(pieces: Uint8Array[], bytes: number): Uint8Array {
  const whole = new Uint8Array(bytes);
  let at = 0;
  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.length;
  }
  return whole;
}

async function bytesOf(response: Response, signal: AbortSignal, most: number, onPiece: () => void = () => {}): Promise<Uint8Array | null> {
  if (response.body === null) return new Uint8Array(0);
  const reader = response.body.getReader();
  const pieces: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const next = await unlessCalledOff(reader.read(), signal);
      if (next.done) return joined(pieces, bytes);
      if (next.value.length === 0) continue;
      bytes += next.value.length;
      if (bytes > most) return null;
      pieces.push(next.value);
      onPiece();
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export function cleanName(value: unknown, most: number): string {
  if (typeof value !== "string") return "";
  return [...value.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, most).join("").trim();
}

function aboutOf(voice: Record<string, unknown>): string | null {
  const labels = isObject(voice.labels) ? voice.labels : {};
  const words = ["accent", "age", "gender"].map((name) => cleanName(labels[name], voiceAboutMost).replace(/_/g, " ")).filter((word) => word !== "");
  const about = words.length > 0 ? words.join(", ") : cleanName(voice.description, voiceAboutMost);
  return about === "" ? null : cleanName(about, voiceAboutMost);
}

export function readElevenVoice(value: unknown): OnlineVoice | null {
  if (!isObject(value) || typeof value.voice_id !== "string" || !onlineVoiceIdPattern.test(value.voice_id) || value.category === "premade") return null;
  const name = cleanName(value.name, voiceNameMost);
  return { id: value.voice_id, name: name === "" ? namelessVoice : name, about: aboutOf(value), made: value.category === "generated" };
}

export function createElevenLabs(options: { key: string; url?: string; fetcher?: typeof fetch; speak?: ElevenLimits; listMs?: number }): ElevenLabs {
  const base = options.url ?? elevenUrl;
  const fetcher = options.fetcher ?? fetch;
  let model: ElevenModel = elevenModels.first;
  let moved: { code: string | null } | null = null;
  let firstWorked = false;
  const notTheModel = new Set<string>();

  async function asked<T>(signal: AbortSignal, firstMs: number, wholeMs: number, job: (within: AbortSignal, next: (ms: number) => void) => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    const late = new AbortController();
    const tooLong = () => late.abort(new ElevenProblem("away"));
    const whole = setTimeout(tooLong, wholeMs);
    let gap = setTimeout(tooLong, firstMs);
    const next = (ms: number) => {
      clearTimeout(gap);
      gap = setTimeout(tooLong, ms);
    };
    try {
      return await job(AbortSignal.any([signal, late.signal]), next);
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      if (error instanceof ElevenProblem) throw error;
      const cause = error instanceof Error && isObject(error.cause) ? error.cause.code : undefined;
      throw new ElevenProblem("away", typeof cause === "string" && unsentCodes.includes(cause));
    } finally {
      clearTimeout(whole);
      clearTimeout(gap);
    }
  }

  async function refused(response: Response, within: AbortSignal): Promise<ElevenRefusal> {
    const body = await bytesOf(response, within, mostRefusalBytes).catch(() => null);
    return refusalOf(response.status, body === null ? "" : new TextDecoder().decode(body), options.key);
  }

  function once(using: ElevenModel, text: string, voice: ElevenVoice, signal: AbortSignal, started: () => void, limits: ElevenLimits, charged: (characters: number) => void): Promise<Uint8Array | ElevenRefusal> {
    return asked(signal, limits.startMs, limits.wholeMs, async (within, next) => {
      const response = await unlessCalledOff(fetcher(`${base}/v1/text-to-speech/${encodeURIComponent(voice.id)}/stream?output_format=${elevenFormat}`, { method: "POST", headers: { "xi-api-key": options.key, "content-type": "application/json" }, body: speechBody(text, using, voice.steady), redirect: "error", signal: within }), within);
      if (response.status !== 200) return refused(response, within);
      const cost = costTold(response.headers.get("character-cost"), [...text].length);
      if (cost !== null) charged(cost);
      if (isOtherType(response.headers.get("content-type"))) {
        void response.body?.cancel().catch(() => {});
        throw new ElevenProblem("away");
      }
      let begun = false;
      const sound = await bytesOf(response, within, mostSoundSeconds * onlineVoiceRate * 2, () => {
        next(limits.gapMs);
        if (!begun) started();
        begun = true;
      });
      if (sound === null || sound.length < 2 || looksLikeText(sound) || hasHeader(sound) || sound.length < leastBytes(text)) throw new ElevenProblem("away");
      return sound.length % 2 === 0 ? sound : sound.slice(0, -1);
    });
  }

  return {
    model: () => model,
    moved: () => (moved === null ? null : { ...moved }),
    async sound(text, voice, signal, started = () => {}, limits = options.speak ?? speakLimits, charged = () => {}) {
      const using = model;
      const made = await once(using, text, voice, signal, started, limits, charged);
      if (made instanceof Uint8Array) {
        firstWorked ||= using === elevenModels.first;
        return made;
      }
      const reason = `${made.trouble} ${made.code}`;
      if (using === elevenModels.next || !made.model || notTheModel.has(reason)) throw new ElevenProblem(made.trouble, true, made.code);
      const again = await once(elevenModels.next, text, voice, signal, started, limits, charged);
      if (!(again instanceof Uint8Array)) {
        if (model === elevenModels.first && again.code === made.code && again.trouble === made.trouble) notTheModel.add(reason);
        throw new ElevenProblem(again.trouble, true, again.code);
      }
      if (firstWorked && !modelCodes.includes(made.code ?? "")) firstWorked = false;
      else if (model === elevenModels.first) {
        model = elevenModels.next;
        moved = { code: made.code };
      }
      return again;
    },
    async voices(signal) {
      const found: OnlineVoice[] = [];
      let token: string | null = null;
      for (let page = 0; page < listPages; page++) {
        const query: string = `page_size=${listPageSize}&include_total_count=false${token === null ? "" : `&next_page_token=${encodeURIComponent(token)}`}`;
        const body = await asked(signal, options.listMs ?? listMs, options.listMs ?? listMs, async (within) => {
          const response = await unlessCalledOff(fetcher(`${base}/v2/voices?${query}`, { headers: { "xi-api-key": options.key }, redirect: "error", signal: within }), within);
          if (response.status !== 200) {
            const why = await refused(response, within);
            throw new ElevenProblem(why.trouble, true, why.code);
          }
          const bytes = await bytesOf(response, within, mostListBytes);
          const fields = bytes === null ? null : parsed(new TextDecoder().decode(bytes));
          if (!isObject(fields) || !Array.isArray(fields.voices)) throw new ElevenProblem("away");
          return fields;
        });
        for (const one of body.voices as unknown[]) {
          const voice = readElevenVoice(one);
          if (voice !== null && !found.some((other) => other.id === voice.id)) found.push(voice);
        }
        token = body.has_more === true && typeof body.next_page_token === "string" && body.next_page_token !== "" && body.next_page_token.length <= 2_000 ? body.next_page_token : null;
        if (token === null) break;
      }
      return [...found.filter((voice) => voice.made), ...found.filter((voice) => !voice.made)].slice(0, mostOnlineVoices);
    },
  };
}
