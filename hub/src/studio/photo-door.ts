import { useEffect, useState } from "preact/hooks";

export const guestDoorWords = "The hub's in guest mode, so no photo is sent to Claude until that's off.";
export const lockedDoorWords = "The hub is locked down, so no photo goes to Claude.";
export const doorEveryMs = 5000;
export const doorMostMs = 10_000;

export function notSentWords(words: string, loggedOut: boolean): string {
  return `${words.replace(/\.?$/, ".")} ${loggedOut ? "The photo goes when you leave this page." : "The photo's still here to send again."}`;
}

async function heard(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(doorMostMs) });
  const json: unknown = await response.json().catch(() => null);
  return response.ok && typeof json === "object" && json !== null ? (json as Record<string, unknown>) : null;
}

export async function photoShut(before: string | null): Promise<string | null> {
  try {
    const [mode, lockdown] = await Promise.all([heard("/api/mode"), heard("/api/lockdown")]);
    return lockdown?.locked === true ? lockedDoorWords : mode?.mode === "guest" ? guestDoorWords : null;
  } catch {
    return before;
  }
}

export function usePhotoShut(): string | null {
  const [shut, setShut] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let timer = 0;
    let last: string | null = null;
    const look = async (): Promise<void> => {
      last = await photoShut(last);
      if (!alive) return;
      setShut(last);
      timer = window.setTimeout(() => void look(), doorEveryMs);
    };
    void look();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);
  return shut;
}
