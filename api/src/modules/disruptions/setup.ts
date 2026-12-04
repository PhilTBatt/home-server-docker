import type { Config } from "../../config.js";
import type { JourneySearch } from "../journeys/search.js";
import type { Notification } from "../notify/notifier.js";
import type { OfficeDays } from "../office/days.js";
import type { TramsView } from "../trams/board.js";
import { createDisruptions, createSentStore, type Disruptions, type DisruptionFacts } from "./disruptions.js";
import { createFeed, type FeedFacts } from "./feed.js";
import { timetableReader } from "./trams.js";
import { disruptionTickMs } from "./wire.js";

export const defaultLeaveMinutes = 8 * 60;

export type DisruptionParts = {
  board?: () => Promise<unknown>;
  trams?: () => Promise<TramsView>;
  timetable: boolean;
  search?: JourneySearch;
  office?: OfficeDays;
  mode?: () => string | null;
  send: (notification: Notification) => Promise<void>;
  log: (facts: DisruptionFacts | FeedFacts, line: string) => void;
  dir?: string;
};

export function disruptionsFor(config: Config, parts: DisruptionParts): Disruptions | undefined {
  const settings = config.disruptions;
  if (settings === undefined) return undefined;
  const office = parts.office;
  return createDisruptions({
    settings,
    stations: { from: config.trains.from, to: config.trains.to, via: config.trains.journey?.at ?? null },
    leaveMinutes: config.features.trainAlerts ? config.trainAlerts.start : defaultLeaveMinutes,
    board: parts.board,
    feed: settings.source === "board" ? undefined : createFeed(settings, { log: (facts) => parts.log(facts, "asked the disruptions api") }),
    timetable: parts.timetable ? timetableReader(parts.dir) : undefined,
    trams: parts.trams,
    search: parts.search,
    office: office === undefined ? undefined : (now) => {
      const view = office.view(now);
      return { today: view.today.office, tomorrow: view.tomorrow.office };
    },
    mode: parts.mode,
    send: parts.send,
    store: createSentStore(parts.dir),
    log: parts.log,
  });
}

export function startDisruptions(disruptions: Disruptions, onClose: (stop: () => void) => void): void {
  const timer = setInterval(() => void disruptions.tick(new Date()).catch(() => undefined), disruptionTickMs);
  timer.unref?.();
  onClose(() => clearInterval(timer));
}
