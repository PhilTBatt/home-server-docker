import { pathToFileURL } from "node:url";
import { readConfig, spendLimitNotes, withoutValue } from "./config.js";

export const jarvisSettingsFine = "Jarvis's settings are fine.";

export function checkSettings(env: Readonly<Record<string, string | undefined>>): { ok: boolean; line: string } {
  try {
    const notes = spendLimitNotes(readConfig(env)).map((note) => `${note}.`);
    return { ok: true, line: [jarvisSettingsFine, ...notes].join("\n") };
  } catch (error) {
    return { ok: false, line: `Jarvis wouldn't start with these settings. ${withoutValue(error instanceof Error ? error.message : "His settings couldn't be read")}.` };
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
