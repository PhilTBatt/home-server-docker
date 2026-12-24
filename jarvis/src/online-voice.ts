export type OnlineVoice = { id: string; name: string; about: string | null; made: boolean };
export type OnlinePick = { id: string; name: string; steady: number };
export const onlineTroubles = ["no-voice", "key", "limit", "plan", "voice-gone", "away"] as const;
export type OnlineTrouble = (typeof onlineTroubles)[number];
export type OnlineUsage = { month: string; characters: number; most: number; costEstimateUsd: number };

export class OnlineVoiceProblem extends Error {
  readonly trouble: OnlineTrouble;
  readonly code: string | null;
  constructor(trouble: OnlineTrouble, message: string, code: string | null = null) {
    super(message);
    this.trouble = trouble;
    this.code = code;
  }
}

export function withCode(words: string, code: string | null): string {
  return code === null ? words : `${words} (their word for it: ${code})`;
}

export type OnlineVoiceControl = {
  picked(): OnlinePick | null;
  trouble(): OnlineTrouble | null;
  code(): string | null;
  usage(): OnlineUsage;
  list(signal: AbortSignal, options?: { fresh?: boolean }): Promise<OnlineVoice[]>;
  pick(id: string, steady: number, signal: AbortSignal): Promise<OnlinePick>;
  sample(id: string, steady: number, line: string, signal: AbortSignal): Promise<Uint8Array>;
  changed(listener: () => void): () => void;
};

export const refusalCodePattern = /^[a-z_]{1,60}$/;
export const steadyLevels = { least: 0, most: 100, usual: 50 } as const;
export const onlineVoiceRate = 24_000;
export const mostOnlineVoices = 60;
export const onlineVoiceIdPattern = /^[A-Za-z0-9]{8,40}$/;
