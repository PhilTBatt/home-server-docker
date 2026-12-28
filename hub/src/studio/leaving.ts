import { useEffect, useRef } from "preact/hooks";

type Heard = { target: unknown; preventDefault: () => void };
type Listens = { addEventListener: (type: string, work: (event: Heard) => void, first?: boolean) => void; removeEventListener: (type: string, work: (event: Heard) => void, first?: boolean) => void };

export type Leaving = { save: () => void; unsure: () => boolean };
export const logInWords = "Log in";

export function whenLeaving(view: Listens, page: Listens & { readonly visibilityState: string }, now: () => Leaving): () => void {
  let toLogIn = false;
  const away = (): void => now().save();
  const hidden = (): void => {
    if (page.visibilityState === "hidden") now().save();
  };
  const tapped = (event: Heard): void => {
    toLogIn = (event.target as Partial<Element> | null)?.closest?.('a[href^="/#"]')?.textContent?.trim() === logInWords;
  };
  const ask = (event: Heard): void => {
    const expected = toLogIn;
    toLogIn = false;
    if (!expected && now().unsure()) event.preventDefault();
  };
  view.addEventListener("pagehide", away);
  view.addEventListener("beforeunload", ask);
  page.addEventListener("visibilitychange", hidden);
  page.addEventListener("click", tapped, true);
  return () => {
    view.removeEventListener("pagehide", away);
    view.removeEventListener("beforeunload", ask);
    page.removeEventListener("visibilitychange", hidden);
    page.removeEventListener("click", tapped, true);
  };
}

export function useLeaving(leaving: Leaving): void {
  const latest = useRef(leaving);
  latest.current = leaving;
  useEffect(() => whenLeaving(window as unknown as Listens, document as unknown as Listens & { readonly visibilityState: string }, () => latest.current), []);
}

export function whenPutAway(work: () => void): () => void {
  const hidden = (): void => {
    if (document.visibilityState === "hidden") work();
  };
  window.addEventListener("pagehide", work, true);
  document.addEventListener("visibilitychange", hidden, true);
  return () => {
    window.removeEventListener("pagehide", work, true);
    document.removeEventListener("visibilitychange", hidden, true);
  };
}
