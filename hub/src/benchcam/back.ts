type Arrived = { location: Pick<Location, "pathname" | "search" | "hash">; history: Pick<History, "state" | "replaceState"> };

export function arriveBench(view: Arrived): void {
  const from = new URLSearchParams(view.location.search).get("from");
  if (from === "app" || from === "studio") view.history.replaceState({ app: true, ...(from === "studio" ? { from } : {}) }, "", `${view.location.pathname}${view.location.hash}`);
}

export function cameFromStudio(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { from?: unknown }).from === "studio";
}
