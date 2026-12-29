import { appendFile, chmod, mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";

export type LocationStore = {
  places(): Promise<string | "missing">;
  append(day: string, lines: string[]): Promise<void>;
  read(day: string): Promise<string[] | "missing">;
  load(name: "state" | "days"): Promise<string | "missing">;
  save(name: "state" | "days", text: string): Promise<void>;
  aside?(name: "state" | "days"): Promise<void>;
  removeAsides?(): Promise<void>;
  trailDays(): Promise<string[]>;
  remove(day: string): Promise<void>;
};

export const locationFolder = "/data/location";
export const trailFile = /^(\d{4}-\d\d-\d\d)\.jsonl$/;

async function readOrMissing(file: string): Promise<string | "missing"> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
    throw error;
  }
}

export function createLocationStore(folder = locationFolder): LocationStore {
  const trail = join(folder, "trail");
  const made = async () => {
    await mkdir(trail, { recursive: true, mode: 0o700 });
    await chmod(folder, 0o700);
    await chmod(trail, 0o700);
  };
  return {
    places: () => readOrMissing(join(folder, "places.json")),
    async append(day, lines) {
      if (lines.length === 0) return;
      await made();
      const file = join(trail, `${day}.jsonl`);
      await appendFile(file, lines.map((line) => `${line}\n`).join(""), { mode: 0o600 });
      await chmod(file, 0o600);
    },
    async read(day) {
      const text = await readOrMissing(join(trail, `${day}.jsonl`));
      return text === "missing" ? text : text.split("\n").filter((line) => line !== "");
    },
    load: (name) => readOrMissing(join(folder, `${name}.json`)),
    async save(name, text) {
      await made();
      await saveAtomically(join(folder, `${name}.json`), text);
    },
    aside: (name) => rename(join(folder, `${name}.json`), join(folder, `${name}.json.bad`)),
    async removeAsides() {
      for (const name of ["state", "days"]) await rm(join(folder, `${name}.json.bad`), { force: true });
    },
    async trailDays() {
      try {
        return (await readdir(trail)).flatMap((name) => trailFile.exec(name)?.[1] ?? []).sort();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw error;
      }
    },
    async remove(day) {
      await rm(join(trail, `${day}.jsonl`), { force: true });
    },
  };
}
