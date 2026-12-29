import { pathToFileURL } from "node:url";
import { builtInLine, leftOffLine, unreadLine } from "./built-in.js";
import { readConfig } from "./config.js";

export const hubSettingsFine = "The hub's settings are fine.";

export function checkSettings(env: Readonly<Record<string, string | undefined>>): { ok: boolean; line: string } {
  try {
    const config = readConfig(env);
    return { ok: true, line: [hubSettingsFine, builtInLine(env), leftOffLine(config.leftOff), unreadLine(config.unread ?? [])].filter((line) => line !== null).join("\n") };
  } catch (error) {
    return { ok: false, line: `The hub wouldn't start with these settings. ${error instanceof Error ? error.message : "Its settings couldn't be read"}.` };
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = checkSettings(process.env);
  if (found.ok) console.log(found.line);
  else {
    console.error(found.line);
    process.exitCode = 1;
  }
}
