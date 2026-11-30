export const soundLabels = ["beeping", "doorbell", "knocking", "alarm", "dog"] as const;
export type SoundLabel = (typeof soundLabels)[number];

export const keptForMs = 24 * 60 * 60_000;
export const mostKept = 50;
export const againWithinMs = 30_000;
export const mostPerHour = 30;

export type HeardSound = { label: SoundLabel; at: string };
export type Refusal = "guest" | "muted" | "again" | "busy";
export type SoundTake = { kept: true; sound: HeardSound } | { kept: false; why: Refusal };
export type SoundsView = { listening: boolean | null; sounds: HeardSound[]; counts: Partial<Record<SoundLabel, number>> };
export type SoundStore = { take(label: SoundLabel, at: Date, state: { guest: boolean; muted: boolean | null }): SoundTake; view(at: Date, muted: boolean | null): SoundsView };

export function readLabel(body: unknown): SoundLabel | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "label") return null;
  const label = (body as { label: unknown }).label;
  return soundLabels.find((one) => one === label) ?? null;
}

export function createSoundStore(): SoundStore {
  let heard: { label: SoundLabel; ms: number }[] = [];
  const keep = (ms: number) => {
    heard = heard.filter((one) => one.ms > ms - keptForMs && one.ms <= ms).slice(-mostKept);
  };
  return {
    take(label, at, state) {
      const ms = at.getTime();
      keep(ms);
      if (state.guest) return { kept: false, why: "guest" };
      if (state.muted === true) return { kept: false, why: "muted" };
      if (heard.some((one) => one.label === label && one.ms > ms - againWithinMs)) return { kept: false, why: "again" };
      if (heard.filter((one) => one.ms > ms - 60 * 60_000).length >= mostPerHour) return { kept: false, why: "busy" };
      heard.push({ label, ms });
      keep(ms);
      return { kept: true, sound: { label, at: at.toISOString() } };
    },
    view(at, muted) {
      keep(at.getTime());
      const counts: Partial<Record<SoundLabel, number>> = {};
      for (const one of heard) counts[one.label] = (counts[one.label] ?? 0) + 1;
      return { listening: muted === null ? null : !muted, sounds: heard.map((one) => ({ label: one.label, at: new Date(one.ms).toISOString() })).reverse(), counts };
    },
  };
}
