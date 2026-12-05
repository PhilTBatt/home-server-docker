import type { Speaker } from "./answer-speech.js";
import { beep, joinSound, silence } from "./beep.js";
import type { Mode } from "./modes.js";
import { playSound, unlessCalledOff } from "./speech.js";

export const doneSoundPeak = 0.12;
export const doneSoundMs = 3_000;
export const doneSoundWaitMs = 1_500;

export function doneSound(rate: number): Uint8Array {
  return joinSound([beep(rate, 660, 50, doneSoundPeak), silence(rate, 20), beep(rate, 880, 70, doneSoundPeak)]);
}

export function failedSound(rate: number): Uint8Array {
  return joinSound([beep(rate, 392, 80, doneSoundPeak), silence(rate, 30), beep(rate, 294, 110, doneSoundPeak)]);
}

export function doneSoundsAllowed(mode: Mode, guest: boolean): boolean {
  return !guest && mode !== "guest" && mode !== "bedtime";
}

async function untilQuiet(ended: Promise<void>, ms: number, signal: AbortSignal): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const given = new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)));
  try {
    await unlessCalledOff(Promise.race([ended, given]), signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function playDoneSound(speaker: Speaker, ok: boolean, signal: AbortSignal, waitMs = doneSoundWaitMs): Promise<void> {
  const rate = speaker.engine.sampleRate;
  await untilQuiet(speaker.lastPlayer.ended, waitMs, signal);
  const startPlayer = (options: { device: string; rate: number }) => {
    const player = speaker.startPlayer(options);
    speaker.lastPlayer.ended = player.ended ?? Promise.resolve();
    return player;
  };
  await playSound(ok ? doneSound(rate) : failedSound(rate), speaker.device, rate, startPlayer, signal);
}

export function doneSoundsFor(speaker: Speaker, ms = doneSoundMs): (ok: boolean) => void {
  return (ok) => void playDoneSound(speaker, ok, AbortSignal.timeout(ms)).catch(() => {});
}
