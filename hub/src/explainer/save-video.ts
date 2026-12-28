import { aacSettings, colourOf, measured, mp4Start, opusSettings, settingsFrom, settingsLookRight, unitsOf, weaver, type Bytes, type Colour, type Packet, type SoundTrack, type Track } from "./mp4.js";

export type SoundKind = "aac" | "opus" | "none";
export type Shoot = { width: number; height: number; fps: number; frames: number; draw(frame: number): CanvasImageSource | Promise<CanvasImageSource>; sound: { rate: number; samples: Float32Array } | null; progress(done: number, all: number): void; stop: AbortSignal };
export type Saved = { blob: Blob; type: string; name: string; sound: SoundKind; ms: number };
export type CanSave = { ok: true; codec: string; sound: SoundKind; words: string } | { ok: false; words: string };
export type Lamp = { readonly released: boolean; release(): Promise<unknown> };
export type Env = {
  VideoEncoder?: typeof VideoEncoder;
  AudioEncoder?: typeof AudioEncoder;
  VideoFrame?: typeof VideoFrame;
  AudioData?: typeof AudioData;
  navigator?: { userAgent?: string; wakeLock?: { request(kind: "screen"): Promise<Lamp> } };
  isSecureContext?: boolean;
};

type Tools = { VideoEncoder: typeof VideoEncoder; VideoFrame: typeof VideoFrame };
type Kept = { settings: Bytes | null; colour: Colour | null };
type Heard = { kind: "aac" | "opus"; packets: Packet[]; track: Omit<SoundTrack, "samples" | "chunks"> };
type Watch = { until<T>(work: T | Promise<T>): Promise<T>; breathe(): Promise<void>; halt(words: string): void; end(): void };
type Looked = { ok: true; tools: Tools; config: VideoEncoderConfig; sound: SoundKind; words: string } | { ok: false; words: string };

class Halt extends Error {}

export const soundRate = 48000;
export const mostWaiting = 4;
export const keySeconds = 2;
export const stoppedWords = "Stopped before the film was finished, so nothing was saved.";

const filmType = "video/mp4";
const filmName = "explainer.mp4";
const tellEveryMs = 400;
const soundBitrate = 128000;
const soundBlock = 4800;
const soundTail = 4096;
const ticks = 1000;
const profiles: readonly string[] = ["6400", "4d00", "4200"];
const levels: readonly { level: number; blocks: number; rate: number }[] = [
  { level: 40, blocks: 8192, rate: 245760 },
  { level: 42, blocks: 8704, rate: 522240 },
  { level: 50, blocks: 22080, rate: 589824 },
  { level: 51, blocks: 36864, rate: 983040 },
  { level: 52, blocks: 36864, rate: 2073600 },
];

export function codecsFor(width: number, height: number, fps: number): string[] {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const fits = levels.find((one) => blocks <= one.blocks && blocks * fps <= one.rate)?.level ?? 52;
  return profiles.map((profile) => `avc1.${profile}${fits.toString(16)}`);
}

export function bitrateFor(width: number, height: number, fps: number): number {
  return Math.max(1_000_000, Math.round((12_000_000 * width * height * fps) / (1920 * 1080 * 30)));
}

function browserName(agent: string): string {
  if (/iPhone|iPad|iPod/.test(agent)) return "This iPhone or iPad";
  if (/SamsungBrowser/.test(agent)) return "Samsung Internet";
  if (/Edg/.test(agent)) return "Edge";
  if (/Firefox/.test(agent)) return /Android/.test(agent) ? "Firefox on Android" : "Firefox";
  if (/Chrome/.test(agent)) return /Linux/.test(agent) && !/Android/.test(agent) ? "Chrome on Linux" : "Chrome";
  return /Safari/.test(agent) ? "Safari" : "This browser";
}

function noEncoderWords(name: string): string {
  if (name === "Firefox on Android") return "Firefox on Android can't make films. Open this page in Chrome on this device instead.";
  if (name === "Firefox") return "This version of Firefox can't make films. Open this page in Chrome or Edge instead.";
  if (name === "This iPhone or iPad") return "This iPhone or iPad is too old to make films in any browser. Update it to iOS 26 or newer, or open this page in Chrome or Edge on a computer.";
  if (name === "Safari") return "This version of Safari can't make films. Update to Safari 26 or newer, or open this page in Chrome or Edge.";
  return "This browser is too old to make films. Open this page in an up-to-date Chrome or Edge, or Safari 26 or newer.";
}

function noPictureWords(name: string, width: number, height: number, fps: number): string {
  const smaller = width * height > 1280 * 720 ? " A smaller film, such as 1280 by 720, may still work here." : "";
  return `${name} can't make an H.264 film at ${width} by ${height} and ${fps} frames a second on this device. Open this page in Chrome or Edge on a Windows computer or a Mac instead.${smaller}`;
}

function filmWords(browser: string, width: number, height: number, sound: SoundKind): string {
  const film = `This makes a ${width} by ${height} MP4 film`;
  const name = browser.replace(/^This/, "this");
  if (sound === "aac") return `${film} with sound, which plays on phones, computers and TVs.`;
  if (sound === "opus") return `${film}, but ${name} can only make its sound as Opus, which may not play on iPhones or some TVs. For sound that plays everywhere, save it from Chrome or Edge on Windows, a Mac or Android.`;
  const instead = name === "this iPhone or iPad" ? "update it to iOS 26 or newer, or open this page in Chrome or Edge on a computer" : name === "Safari" ? "update to Safari 26 or newer, or open this page in Chrome or Edge" : "open this page in an up-to-date Chrome or Edge";
  return `${film} with no sound, because ${name} can't make any for a film. For sound, ${instead}.`;
}

function saidBy(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).trim().replace(/\.+$/, "") || "it gave no reason";
}

function copied(source: AllowSharedBufferSource): Bytes {
  return ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice() : new Uint8Array(source).slice();
}

function bytesOf(chunk: EncodedVideoChunk | EncodedAudioChunk): Bytes {
  const out = new Uint8Array(chunk.byteLength);
  chunk.copyTo(out);
  return out;
}

function unpacked(config: VideoEncoderConfig, kept: Kept, chunk: EncodedVideoChunk, meta: EncodedVideoChunkMetadata | undefined): Bytes {
  const said = meta?.decoderConfig;
  if (said?.colorSpace) kept.colour ??= colourOf(said.colorSpace);
  const data = bytesOf(chunk);
  if (config.avc?.format === "annexb") {
    const units = unitsOf(data);
    kept.settings ??= settingsFrom(units);
    return measured(units);
  }
  if (kept.settings === null && said?.description !== undefined) {
    const given = copied(said.description);
    if (settingsLookRight(given)) kept.settings = given;
  }
  return data;
}

async function reallyWorks(tools: Tools, config: VideoEncoderConfig): Promise<boolean> {
  const kept: Kept = { settings: null, colour: null };
  const { width, height } = config;
  let got = 0;
  let broke = false;
  let encoder: VideoEncoder | null = null;
  try {
    if (!(await tools.VideoEncoder.isConfigSupported(config)).supported) return false;
    encoder = new tools.VideoEncoder({
      output: (chunk, meta) => {
        unpacked(config, kept, chunk, meta);
        got += 1;
      },
      error: () => {
        broke = true;
      },
    });
    encoder.configure(config);
    const blank = new Uint8Array(width * height * 4);
    for (const n of [0, 1]) {
      const frame = new tools.VideoFrame(blank, { format: "RGBX", codedWidth: width, codedHeight: height, timestamp: n * 33333, duration: 33333 });
      try {
        encoder.encode(frame, { keyFrame: n === 0 });
      } finally {
        frame.close();
      }
    }
    await encoder.flush();
    return got === 2 && !broke && kept.settings !== null;
  } catch {
    return false;
  } finally {
    if (encoder !== null && encoder.state !== "closed") encoder.close();
  }
}

async function pictureConfig(tools: Tools, width: number, height: number, fps: number): Promise<VideoEncoderConfig | null> {
  for (const codec of codecsFor(width, height, fps)) {
    for (const format of ["avc", "annexb"] as const) {
      const config: VideoEncoderConfig = { codec, width, height, bitrate: bitrateFor(width, height, fps), framerate: fps, latencyMode: "quality", bitrateMode: "variable", avc: { format } };
      if (await reallyWorks(tools, config)) return config;
    }
  }
  return null;
}

function soundConfig(kind: "aac" | "opus", rate: number): AudioEncoderConfig {
  return { codec: kind === "aac" ? "mp4a.40.2" : "opus", sampleRate: rate, numberOfChannels: 1, bitrate: soundBitrate };
}

async function soundKinds(env: Env, rate: number): Promise<("aac" | "opus")[]> {
  const kinds: ("aac" | "opus")[] = [];
  if (env.AudioEncoder === undefined || env.AudioData === undefined) return kinds;
  for (const kind of ["aac", "opus"] as const) {
    if (kind === "aac" && aacSettings(rate, 1) === null) continue;
    const answer = await env.AudioEncoder.isConfigSupported(soundConfig(kind, rate)).catch(() => null);
    if (answer?.supported) kinds.push(kind);
  }
  return kinds;
}

async function lookAt(env: Env, width: number, height: number, fps: number): Promise<Looked> {
  const name = browserName(env.navigator?.userAgent ?? "");
  if (!env.isSecureContext) return { ok: false, words: "Saving a film needs the secure address: open https://hub.home on this device." };
  if (env.VideoEncoder === undefined || env.VideoFrame === undefined) return { ok: false, words: noEncoderWords(name) };
  if (!(width > 0 && height > 0 && width % 2 === 0 && height % 2 === 0)) return { ok: false, words: `A film's width and height must both be even numbers, and ${width} by ${height} isn't.` };
  const tools: Tools = { VideoEncoder: env.VideoEncoder, VideoFrame: env.VideoFrame };
  const config = await pictureConfig(tools, width, height, fps);
  if (config === null) return { ok: false, words: noPictureWords(name, width, height, fps) };
  const sound = (await soundKinds(env, soundRate))[0] ?? "none";
  return { ok: true, tools, config, sound, words: filmWords(name, width, height, sound) };
}

export async function canSave(width: number, height: number, fps: number, env: Env = globalThis): Promise<CanSave> {
  const looked = await lookAt(env, width, height, fps);
  return looked.ok ? { ok: true, codec: looked.config.codec, sound: looked.sound, words: looked.words } : looked;
}

function watchOver(stop: AbortSignal): Watch {
  const channel = new MessageChannel();
  let turn: () => void = () => undefined;
  let giveUp: (why: Halt) => void = () => undefined;
  let halted: Halt | null = null;
  const halt = (words: string): void => {
    halted ??= new Halt(words);
    giveUp(halted);
  };
  const stopped = (): void => halt(stoppedWords);
  const until = <T>(work: T | Promise<T>): Promise<T> =>
    new Promise<T>((yes, no) => {
      giveUp = no;
      if (halted !== null) no(halted);
      Promise.resolve(work).then(yes, no);
    });
  channel.port1.onmessage = () => turn();
  stop.addEventListener("abort", stopped);
  return {
    until,
    halt,
    breathe: () =>
      until(
        new Promise<void>((done) => {
          turn = done;
          channel.port2.postMessage(0);
        }),
      ),
    end: () => {
      stop.removeEventListener("abort", stopped);
      channel.port1.close();
    },
  };
}

function keepAwake(env: Env): { again(): void; letGo(): void } {
  let lamp: Lamp | null = null;
  let asking = false;
  let over = false;
  const ask = async (): Promise<void> => {
    if (asking || over || (lamp !== null && !lamp.released)) return;
    asking = true;
    try {
      lamp = (await env.navigator?.wakeLock?.request("screen")) ?? null;
      if (over) await lamp?.release();
    } catch {
      lamp = null;
    } finally {
      asking = false;
    }
  };
  void ask();
  return {
    again: () => void ask(),
    letGo: () => {
      over = true;
      lamp?.release().catch(() => undefined);
    },
  };
}

async function packed(kind: "aac" | "opus", rate: number, samples: Float32Array, length: number, env: Env, watch: Watch): Promise<Heard | null> {
  if (env.AudioEncoder === undefined || env.AudioData === undefined) return null;
  const packets: Packet[] = [];
  let head: Bytes | null = null;
  let broke = false;
  const encoder = new env.AudioEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.description !== undefined) head ??= copied(meta.decoderConfig.description);
      packets.push({ data: bytesOf(chunk), lasts: kind === "aac" ? 1024 : Math.round(((chunk.duration ?? 20000) * 48) / 1000) });
    },
    error: () => {
      broke = true;
    },
  });
  try {
    encoder.configure(soundConfig(kind, rate));
    for (let at = 0; at < length + soundTail; at += soundBlock) {
      const block = new Float32Array(soundBlock);
      block.set(samples.subarray(at, Math.min(at + soundBlock, length)));
      const data = new env.AudioData({ format: "f32-planar", sampleRate: rate, numberOfChannels: 1, numberOfFrames: soundBlock, timestamp: Math.round((at * 1e6) / rate), data: block });
      try {
        encoder.encode(data);
      } finally {
        data.close();
      }
      if (at % (soundBlock * 10) === 0) await watch.breathe();
    }
    await watch.until(encoder.flush());
  } catch (error) {
    if (error instanceof Halt) throw error;
    return null;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  if (broke || packets.length === 0) return null;
  const aac = kind === "aac" ? aacSettings(rate, 1) : null;
  const { settings, skip } = aac === null ? opusSettings(head, 1, rate) : { settings: aac, skip: 1024 };
  const timescale = kind === "aac" ? rate : 48000;
  const heard = Math.round((length * timescale) / rate);
  let from = 0;
  const wanted = packets.filter((packet) => {
    const starts = from;
    from += packet.lasts;
    return starts < skip + heard;
  });
  return { kind, packets: wanted, track: { kind: "sound", codec: kind, settings, channels: 1, rate, timescale, skip, length: heard } };
}

async function soundOf(shoot: Shoot, env: Env, watch: Watch): Promise<Heard | null> {
  if (shoot.sound === null) return null;
  const { rate, samples } = shoot.sound;
  const kinds = await soundKinds(env, rate);
  for (const kind of kinds) {
    const heard = await packed(kind, rate, samples, Math.round((shoot.frames * rate) / shoot.fps), env, watch);
    if (heard !== null) return heard;
  }
  if (kinds.length > 0) throw new Halt("The browser's sound encoder stopped before the film's sound was ready, so nothing was saved. Close other tabs and try again.");
  return null;
}

async function film(shoot: Shoot, looked: Looked & { ok: true }, heard: Heard | null, watch: Watch, again: () => void): Promise<Blob> {
  const { width, height, fps } = shoot;
  const frames = Math.ceil(shoot.frames);
  const { tools, config } = looked;
  const timescale = Math.round(fps * ticks);
  const pieces: Blob[] = [];
  const kept: Kept = { settings: null, colour: null };
  const woven = weaver((piece) => pieces.push(new Blob([piece])), timescale, heard?.track.timescale ?? soundRate, heard?.packets ?? []);
  const startOf = (frame: number): number => Math.round((frame * 1e6) / fps);
  const timeOf = (frame: number): string => `${(frame / fps).toFixed(1)} seconds in`;
  let at = 0;
  let told = performance.now();
  const encoder = new tools.VideoEncoder({
    output: (chunk, meta) => woven.add(unpacked(config, kept, chunk, meta), Math.round((chunk.timestamp * fps) / 1e6) * ticks, ticks, chunk.type === "key"),
    error: (error) => watch.halt(`The browser's film encoder stopped ${timeOf(at)} (${saidBy(error)}), so nothing was saved. Close other tabs and try again.`),
  });
  const taken = async (frame: number): Promise<VideoFrame> => {
    try {
      return new tools.VideoFrame(await watch.until(shoot.draw(frame)), { timestamp: startOf(frame), duration: startOf(frame + 1) - startOf(frame) });
    } catch (error) {
      throw error instanceof Halt ? error : new Halt(`The picture ${timeOf(frame)} couldn't be drawn (${saidBy(error)}), so nothing was saved.`);
    }
  };
  try {
    encoder.configure(config);
    shoot.progress(0, frames);
    for (at = 0; at < frames; at += 1) {
      const frame = await taken(at);
      try {
        encoder.encode(frame, { keyFrame: at % Math.round(fps * keySeconds) === 0 });
      } finally {
        frame.close();
      }
      await watch.breathe();
      while (encoder.encodeQueueSize > mostWaiting) await watch.until(new Promise<void>((done) => encoder.addEventListener("dequeue", () => done(), { once: true })));
      if (at % Math.ceil(fps) === 0) again();
      if (performance.now() - told < tellEveryMs) continue;
      told = performance.now();
      shoot.progress(at + 1, frames);
    }
    await watch.until(encoder.flush());
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  woven.finish();
  if (woven.picture.samples.length !== frames) throw new Halt(`The browser's film encoder lost some of the pictures (${woven.picture.samples.length} of ${frames} came back), so nothing was saved. Try again.`);
  if (kept.settings === null) throw new Halt("The browser's film encoder never said how to play its film back, so nothing was saved. Open this page in Chrome or Edge instead.");
  const tracks: Track[] = [{ kind: "picture", settings: kept.settings, width, height, timescale, colour: kept.colour ?? colourOf(null), ...woven.picture }];
  if (heard !== null) tracks.push({ ...heard.track, ...woven.sound });
  shoot.progress(frames, frames);
  return new Blob([mp4Start(tracks, woven.size()), ...pieces], { type: filmType });
}

export async function saveVideo(shoot: Shoot, env: Env = globalThis): Promise<Saved | { problem: string }> {
  const began = performance.now();
  if (!(shoot.frames > 0)) return { problem: "There is nothing to film yet." };
  if (shoot.stop.aborted) return { problem: stoppedWords };
  const watch = watchOver(shoot.stop);
  const awake = keepAwake(env);
  try {
    const looked = await watch.until(lookAt(env, shoot.width, shoot.height, shoot.fps));
    if (!looked.ok) return { problem: looked.words };
    const heard = await soundOf(shoot, env, watch);
    const blob = await film(shoot, looked, heard, watch, awake.again);
    return { blob, type: filmType, name: filmName, sound: heard?.kind ?? "none", ms: Math.round(performance.now() - began) };
  } catch (error) {
    return { problem: error instanceof Halt ? error.message : `The film couldn't be made (${saidBy(error)}), so nothing was saved. Close other tabs and try again.` };
  } finally {
    awake.letGo();
    watch.end();
  }
}
