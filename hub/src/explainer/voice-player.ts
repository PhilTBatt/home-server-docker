import type { Film } from "./film.js";

export type Clips = Readonly<Record<string, AudioBuffer>>;
export type Sound = ReturnType<typeof createSound>;
type Context = Pick<AudioContext, "currentTime" | "createBufferSource" | "createGain" | "destination" | "resume" | "state" | "close">;

export function createSound(make: () => Context = () => new AudioContext({ latencyHint: "interactive" })) {
  let context: Context | null = null;
  let playing: AudioBufferSourceNode[] = [];
  let turn = 0;
  const stop = () => {
    turn += 1;
    for (const one of playing) {
      try {
        one.stop();
      } catch {
        continue;
      }
    }
    playing = [];
  };
  return {
    stop,
    async play(film: Film, clips: Clips, from: number, on: boolean): Promise<void> {
      stop();
      const mine = turn;
      if (!on || Object.keys(clips).length === 0) return;
      context ??= make();
      if (context.state === "suspended") await context.resume();
      if (mine !== turn) return;
      const start = context.currentTime + 0.03;
      const gain = context.createGain();
      gain.connect(context.destination);
      for (const beat of film.beats) {
        const clip = clips[beat.moment.id];
        if (clip === undefined) continue;
        const at = beat.from + beat.speaks;
        if (at + clip.duration <= from) continue;
        const source = context.createBufferSource();
        source.buffer = clip;
        source.connect(gain);
        source.start(start + Math.max(0, at - from), Math.max(0, from - at));
        playing.push(source);
      }
    },
    close() {
      stop();
      void context?.close();
      context = null;
    },
  };
}

export async function decoded(bytes: ArrayBuffer, rate = 48000): Promise<AudioBuffer | null> {
  try {
    return await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes);
  } catch {
    return null;
  }
}

export function trackOf(film: Film, clips: Clips, rate: number): Float32Array | null {
  if (Object.keys(clips).length === 0) return null;
  const out = new Float32Array(Math.ceil(film.total * rate));
  for (const beat of film.beats) {
    const clip = clips[beat.moment.id];
    if (clip === undefined) continue;
    const samples = clip.getChannelData(0);
    const start = Math.round((beat.from + beat.speaks) * rate);
    for (let at = 0; at < samples.length && start + at < out.length; at += 1) out[start + at] = (out[start + at] as number) + (samples[at] as number);
  }
  return out;
}

export function voiceOf(clips: Clips): Record<string, number> {
  return Object.fromEntries(Object.entries(clips).map(([id, clip]) => [id, Math.round(clip.duration * 100) / 100]));
}
