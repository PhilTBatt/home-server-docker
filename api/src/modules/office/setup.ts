import { join } from "node:path";
import type { Config } from "../../config.js";
import { dataDir } from "../modes/setup.js";
import { createOfficeDays, createOfficeStore, type OfficeDays, type OfficeLog } from "./days.js";

export function officeFor(config: Pick<Config, "officeDays">, log: OfficeLog = {}, dir = dataDir): OfficeDays | undefined {
  if (config.officeDays === undefined) return undefined;
  return createOfficeDays({ settings: config.officeDays, store: createOfficeStore(join(dir, "office-days.json")), log });
}
