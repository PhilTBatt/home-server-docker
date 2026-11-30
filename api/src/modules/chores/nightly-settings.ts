export const defaultNightlyAt = 4 * 60;

export type NightlySettings = { on: true; at: number };

export function readNightlyAt(text: string): number | null {
  const match = /^(\d\d):(\d\d)$/.exec(text);
  if (match === null || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}
