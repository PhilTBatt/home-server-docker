import type { Config } from "../../config.js";

export function scenesOn(config: Pick<Config, "room">): boolean {
  return config.room !== undefined && config.room.lights !== null;
}
