type Kept = { doc?: { id?: unknown }; dirty?: unknown } | null;
type View = { location: Pick<Location, "search">; sessionStorage: Pick<Storage, "getItem" | "removeItem">; fetch: (url: string, init: RequestInit) => Promise<unknown> };

export type StudioKeys = { kept: string; lesson: string; open: string };

const idPattern = /^[0-9a-f]{8}$/;

export function askedToOpen(search: string): string | null {
  const id = new URLSearchParams(search).get("open");
  return id !== null && idPattern.test(id) ? id : null;
}

function keptIn(text: string | null): Kept {
  try {
    const value: unknown = text === null ? null : JSON.parse(text);
    return typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

export function openAsked(view: View, keys: StudioKeys): string | null {
  const id = askedToOpen(view.location.search);
  if (id === null) return null;
  try {
    const kept = keptIn(view.sessionStorage.getItem(keys.kept));
    if (kept?.doc?.id !== id) {
      if (kept?.dirty === true) {
        const his = kept.doc?.id;
        if (typeof his === "string" && idPattern.test(his)) view.fetch(keys.open, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: his }) }).catch(() => undefined);
        return null;
      }
      view.sessionStorage.removeItem(keys.kept);
    }
    view.sessionStorage.removeItem(keys.lesson);
  } catch {
    return null;
  }
  return id;
}
