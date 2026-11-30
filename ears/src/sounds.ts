export const soundLabels = ["beeping", "doorbell", "knocking", "alarm", "dog"] as const;
export type SoundLabel = (typeof soundLabels)[number];

export const soundModes = ["off", "beeps"] as const;
export type SoundMode = (typeof soundModes)[number];

export type HeardSound = { n: number; label: SoundLabel; at: string };
export type SoundsView = { last: number; sounds: HeardSound[] };
export type Sounds = { push(sound: Uint8Array): void; read(after: number): SoundsView; clear(): void; forget(): void };
export type Labeller = { push(samples: Int16Array, at: number): SoundLabel[]; clear(): void };

export const sampleRate = 16_000;
export const windowSamples = 512;
export const windowMs = (windowSamples / sampleRate) * 1000;
export const lowestHz = 400;
export const highestHz = 5_000;
export const toneShare = 0.6;
export const quietestTone = 250;
export const shortestBeepWindows = 3;
export const longestBeepWindows = 64;
export const beepsForLabel = 3;
export const beepsWithinMs = 12_000;
export const sameToneBins = 2;
export const labelAgainMs = 60_000;
export const keptSounds = 20;
export const keptForMs = 10 * 60_000;

export function readSoundsSetting(value: string | undefined, wake: boolean): SoundMode {
  const setting = value?.trim() ?? "";
  if (setting === "" || setting === "off") return "off";
  if (setting !== "beeps") throw new Error(`EARS_SOUNDS must be off or beeps, not "${setting}"`);
  if (!wake) throw new Error("EARS_SOUNDS is beeps, but ears only hears the room while it listens for the wake word, so it needs EARS_WAKE=on too. Set that, or set EARS_SOUNDS=off");
  return "beeps";
}

function fftPower(samples: Int16Array, from: number): Float64Array {
  const size = windowSamples;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = samples[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    for (let start = 0; start < size; start += length) {
      for (let k = 0; k < length / 2; k++) {
        const wr = Math.cos(angle * k);
        const wi = Math.sin(angle * k);
        const a = start + k;
        const b = a + length / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
  const power = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) power[i] = re[i] * re[i] + im[i] * im[i];
  return power;
}

export type Tone = { bin: number; share: number; level: number };

export function toneOf(samples: Int16Array, from = 0): Tone {
  let sum = 0;
  for (let i = 0; i < windowSamples; i++) sum += samples[from + i] * samples[from + i];
  const level = Math.sqrt(sum / windowSamples);
  const power = fftPower(samples, from);
  const first = Math.ceil((lowestHz * windowSamples) / sampleRate);
  const last = Math.floor((highestHz * windowSamples) / sampleRate);
  let total = 0;
  for (let bin = 1; bin < power.length; bin++) total += power[bin];
  let best = first;
  for (let bin = first; bin <= last; bin++) if (power[bin] > power[best]) best = bin;
  const peak = power[best] + (best > first ? power[best - 1] : 0) + (best < last ? power[best + 1] : 0);
  return { bin: best, share: total === 0 ? 0 : peak / total, level };
}

export function createBeepLabeller(): Labeller {
  let run: { bin: number; windows: number } | null = null;
  let beeps: { bin: number; at: number }[] = [];
  let labelledAt = -Infinity;
  const endRun = (at: number): SoundLabel[] => {
    const ended = run;
    run = null;
    if (ended === null || ended.windows < shortestBeepWindows || ended.windows > longestBeepWindows) return [];
    beeps = beeps.filter((one) => one.at > at - beepsWithinMs);
    beeps.push({ bin: ended.bin, at });
    const alike = beeps.filter((one) => Math.abs(one.bin - ended.bin) <= sameToneBins);
    if (alike.length < beepsForLabel || at - labelledAt < labelAgainMs) return [];
    labelledAt = at;
    beeps = [];
    return ["beeping"];
  };
  return {
    push(samples, at) {
      const heard: SoundLabel[] = [];
      for (let from = 0; from + windowSamples <= samples.length; from += windowSamples) {
        const when = at - ((samples.length - from - windowSamples) / sampleRate) * 1000;
        const tone = toneOf(samples, from);
        const tonal = tone.level >= quietestTone && tone.share >= toneShare;
        if (tonal && run !== null && Math.abs(tone.bin - run.bin) <= sameToneBins) {
          run.windows++;
          continue;
        }
        heard.push(...endRun(when));
        if (tonal) run = { bin: tone.bin, windows: 1 };
      }
      return heard;
    },
    clear() {
      run = null;
      beeps = [];
    },
  };
}

export function hearsIn(state: string): boolean {
  return state !== "muted" && state !== "failed";
}

export function soundsFor(sounds: Sounds, hearing: boolean, after: number): SoundsView {
  if (hearing) return sounds.read(after);
  sounds.forget();
  return { last: sounds.read(after).last, sounds: [] };
}

export function createSounds(labeller: Labeller, now: () => number = () => Date.now(), log: (line: string) => void = () => {}): Sounds {
  let carry = new Uint8Array(0);
  let heard: (HeardSound & { ms: number })[] = [];
  let last = 0;
  const keep = (at: number) => {
    heard = heard.filter((one) => one.ms > at - keptForMs).slice(-keptSounds);
  };
  return {
    push(sound) {
      const joined = new Uint8Array(carry.length + sound.length);
      joined.set(carry);
      joined.set(sound, carry.length);
      const whole = joined.length - (joined.length % (windowSamples * 2));
      carry = joined.slice(whole);
      if (whole === 0) return;
      const view = new DataView(joined.buffer, joined.byteOffset, whole);
      const samples = new Int16Array(whole / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true);
      const at = now();
      for (const label of labeller.push(samples, at)) {
        last++;
        heard.push({ n: last, label, at: new Date(at).toISOString(), ms: at });
        log(`Sound ${last} labelled ${label}.`);
      }
      keep(at);
    },
    read(after) {
      keep(now());
      return { last, sounds: heard.filter((one) => one.n > after).map(({ n, label, at }) => ({ n, label, at })) };
    },
    clear() {
      carry = new Uint8Array(0);
      labeller.clear();
    },
    forget() {
      carry = new Uint8Array(0);
      labeller.clear();
      heard = [];
    },
  };
}
