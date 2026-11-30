import { join } from "node:path";
import type { Config } from "../../config.js";
import type { EventFeed } from "../events/feed.js";
import { dataDir } from "../modes/setup.js";
import type { Modes } from "../modes/modes.js";
import type { Reminders } from "../reminders/reminders.js";
import { createPatternStore } from "./patterns.js";
import { createPatterns, type PatternLog, type Patterns } from "./service.js";

export function patternsFor(config: Pick<Config, "modes" | "trainAlerts" | "features">, feed: EventFeed, modes: Modes | undefined, reminders: Reminders | undefined, log: PatternLog = {}, dir = dataDir): Patterns {
  return createPatterns({
    store: createPatternStore(join(dir, "patterns.json")),
    feed,
    reminders,
    mode: () => modes?.view().mode ?? null,
    context: () => ({
      reminders: reminders === undefined ? null : reminders.list(),
      bedtimeFrom: modes === undefined ? null : config.modes.bedtimeFrom,
      trainDays: config.features.trainAlerts ? config.trainAlerts.days : null,
      trainReminder: config.features.trainAlerts ? config.trainAlerts.reminder : null,
    }),
    log,
  });
}
