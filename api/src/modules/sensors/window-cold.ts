import type { EventSink } from "../events/feed.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import type { Sensors } from "./sensors.js";

export const openForMs = 10 * 60_000;
export type WindowCold = { tick(now: Date): Promise<number> };
export type WindowColdDeps = { sensors: Pick<Sensors, "view">; outside: () => number | null; below: number; send: (notification: Notification) => Promise<void>; locked: () => boolean; events?: EventSink; log?: (facts: { event: "pinged" | "not sent" }) => void };

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function windowNote(since: Date, outside: number, several: boolean): Notification {
  return { title: several ? "A window's open and it's cold out" : "Your window's open and it's cold out", message: `Open since ${clock.format(since)}, and it's ${Math.round(outside)}\u00b0C outside.`, tags: "snowflake", click: appLinks.sensors };
}

export function createWindowCold(deps: WindowColdDeps): WindowCold {
  const pinged = new Map<string, string>();

  return {
    async tick(now) {
      const windows = deps.sensors.view(now).filter((board) => board.role === "window");
      for (const id of [...pinged.keys()]) if (!windows.some((board) => board.id === id && board.open?.now === true && board.open.since === pinged.get(id))) pinged.delete(id);
      if (deps.locked()) return 0;
      const outside = deps.outside();
      if (outside === null || !(outside < deps.below)) return 0;
      let sent = 0;
      for (const board of windows) {
        if (board.quiet || board.open === null || !board.open.now || pinged.get(board.id) === board.open.since) continue;
        const since = Date.parse(board.open.since);
        if (now.getTime() - since < openForMs) continue;
        try {
          await deps.send(windowNote(new Date(since), outside, windows.length > 1));
        } catch {
          deps.log?.({ event: "not sent" });
          continue;
        }
        pinged.set(board.id, board.open.since);
        sent++;
        deps.events?.post("window.cold", {}, now);
        deps.log?.({ event: "pinged" });
      }
      return sent;
    },
  };
}
