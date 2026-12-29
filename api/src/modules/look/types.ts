export const lookTones = ["next", "watch", "bad", "jarvis", "field", "civic", "media", "pink", "soft", "stone"] as const;
export type LookTone = (typeof lookTones)[number];
export type LookState = "ok" | "empty" | "failed" | "off" | "waiting";
export type LookRow = [string, string];
export type LookWords = { kick: string; big: string; sub: string; rows: LookRow[] };
export type LookBody = LookWords & {
  state: LookState;
  tone: LookTone;
  draw: Record<string, unknown> | null;
  flip?: { on: string; off: string; words: LookWords };
  credit?: string;
};
export type LookTab = { id: string; name: string; chip?: string; of?: string; body: LookBody | null };
export type LookPage = { kind: "look"; id: string; title: string; under: string; bar: "tabs" | "toggle" | "steps"; at: string; opens: string; guest: boolean; tabs: LookTab[] };
export type LookNote = { tone: "bad" | "next"; what: string; since: string; tab?: string; whole?: { what: string; since: string } };
export type LookHome = { kind: "home"; home: LookPage; notes: LookNote[]; morning: LookPage | null; leave: LookPage | null; night: LookPage | null };
export type LookAsk = { tab: string | null; guest: boolean; now: Date; picked: string | null };
export type LookReader = (ask: LookAsk) => Promise<LookPage>;
