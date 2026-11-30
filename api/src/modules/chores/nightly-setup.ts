import { join } from "node:path";
import { dataDir } from "../modes/setup.js";
import { sendToNtfy } from "../notify/notifier.js";
import type { Chores } from "./chores.js";
import { createNightly, createNightlyStore, type Nightly, type NightlyLog, type NightlySettings } from "./nightly.js";

export function nightlyFor(settings: NightlySettings, chores: Chores, topic: string, log: NightlyLog = {}, dir = dataDir): Nightly {
  return createNightly({ settings, chores, store: createNightlyStore(join(dir, "nightly-tests.json")), send: (notification) => sendToNtfy(topic, notification), log });
}
