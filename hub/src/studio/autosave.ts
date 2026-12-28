import { useEffect, useRef } from "preact/hooks";

export type SaveKind = "saved" | "saving" | "waiting" | "new" | "failing" | "login";
export type SaveStatus = { kind: SaveKind; words: string; short?: string };
export type SaveState = { loggedOut: boolean; loginWords: string; damaged?: string | null; failing: string | null; dirty: boolean; sending: boolean; fresh: boolean };

export const saveAfterMs = 800;
export const retryAfter: readonly number[] = [2000, 5000, 15000];
export const saved: SaveStatus = { kind: "saved", words: "Saved" };
export const saving: SaveStatus = { kind: "saving", words: "Saving…" };
export const waiting: SaveStatus = { kind: "waiting", words: "Not saved yet" };
export const fresh: SaveStatus = { kind: "new", words: "New: saves on its first change" };

export const cantSave = "Can't save";

export function damagedWords(things: string, file: string): string {
  return `Your saved ${things} can't be read: the hub's file of them is damaged, and it's been left as it is. What you make now is kept in this tab only, and saves once api/data/${file} is put right or back from a backup.`;
}

export function couldnt(what: string, failure: { why: string; words: string }): string {
  return failure.why === "login" || failure.why === "damaged" ? failure.words : `Couldn't ${what}: ${failure.words}.`;
}

export function retryDelay(attempt: number): number {
  return retryAfter[attempt] ?? 30000;
}

export function saveStatus(state: SaveState): SaveStatus {
  if (state.loggedOut) return { kind: "login", words: state.loginWords };
  if (state.damaged !== undefined && state.damaged !== null) return { kind: "failing", words: state.damaged, short: cantSave };
  if (state.failing !== null && state.dirty) return { kind: "failing", words: state.failing };
  return state.sending ? saving : state.dirty ? waiting : state.fresh ? fresh : saved;
}

export function shortStatus(status: SaveStatus): string {
  return status.short !== undefined ? status.short : status.kind === "failing" ? "Not saved" : status.kind === "login" ? "Not logged in" : status.words;
}

export function savedNews(was: SaveKind, status: SaveStatus): string | null {
  if (was === status.kind) return null;
  if (status.kind === "saved" && (was === "saving" || was === "waiting" || was === "failing")) return "Saved";
  if (status.kind === "failing") return status.short !== undefined ? status.words : `Not saved: ${status.words}`;
  if (status.kind === "login") return status.words;
  return null;
}

export function useSaveNews(status: SaveStatus, announce: (words: string) => void): void {
  const was = useRef(status.kind);
  useEffect(() => {
    const news = savedNews(was.current, status);
    was.current = status.kind;
    if (news !== null) announce(news);
  }, [status.kind]);
}

export function readKept<T>(key: string, read: (value: unknown) => T | null): T | null {
  try {
    const text = sessionStorage.getItem(key);
    return text === null ? null : read(JSON.parse(text));
  } catch {
    return null;
  }
}

export function keepIn(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}
