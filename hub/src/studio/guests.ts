import { useEffect, useState } from "preact/hooks";

export type Guests = "unknown" | "here" | "none";
export const guestLookMs = 10_000;

export async function lookForGuests(before: Guests, ask: typeof fetch = fetch): Promise<Guests> {
  const response = await ask("/api/mode", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(guestLookMs) }).catch(() => null);
  const said: unknown = response?.ok === true ? await response.json().catch(() => null) : null;
  const mode = typeof said === "object" && said !== null && "mode" in said ? said.mode : null;
  if (typeof mode === "string") return mode === "guest" ? "here" : "none";
  return response?.status === 404 || before === "unknown" ? "none" : before;
}

export function useGuests(): Guests {
  const [guests, setGuests] = useState<Guests>("unknown");
  useEffect(() => {
    let turn = 0;
    let last: Guests = "unknown";
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const mine = ++turn;
      const now = await lookForGuests(last);
      if (mine !== turn) return;
      last = now;
      setGuests(now);
    };
    void look();
    const timer = window.setInterval(look, guestLookMs);
    document.addEventListener("visibilitychange", look);
    return () => {
      turn = -1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return guests;
}
