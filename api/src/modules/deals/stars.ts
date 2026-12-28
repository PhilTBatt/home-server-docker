import { readFile, rename, writeFile } from "node:fs/promises";

export type StarBook = {
  read(): Promise<{ starred: string[]; damaged: boolean }>;
  set(id: string, on: boolean): Promise<"saved" | "damaged" | "unsaved">;
};

export type StarLog = (facts: { event: "unreadable" | "unsaved" }, line: string) => void;

export const starsFile = "starred-ideas.json";
export const mostStars = 200;
const idPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function readStars(text: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const { version, starred } = parsed as Record<string, unknown>;
  if (version !== 1 || !Array.isArray(starred) || starred.length > mostStars) return null;
  if (!starred.every((id): id is string => typeof id === "string" && id.length <= 40 && idPattern.test(id))) return null;
  return [...new Set(starred)];
}

export function writeStars(starred: readonly string[]): string {
  return `${JSON.stringify({ version: 1, starred }, null, 2)}\n`;
}

export function createStarBook(file: string | null, log: StarLog = () => {}): StarBook {
  let held: string[] | null = null;
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();

  async function load(): Promise<string[]> {
    if (held !== null && !damaged) return held;
    if (file === null) return (held = []);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      text = (error as NodeJS.ErrnoException).code === "ENOENT" ? writeStars([]) : "";
    }
    const read = readStars(text);
    const was = damaged;
    damaged = read === null;
    if (damaged && !was) log({ event: "unreadable" }, "the starred ideas couldn't be read, so none are shown and nothing is written over the file");
    return (held = read ?? []);
  }

  return {
    async read() {
      await turn;
      return { starred: [...(await load())], damaged };
    },
    set(id, on) {
      const run = turn.then(async () => {
        const before = await load();
        if (damaged) return "damaged" as const;
        const next = [...(on ? [id] : []), ...before.filter((one) => one !== id)].slice(0, mostStars);
        if (file !== null) {
          const temporary = `${file}.tmp`;
          try {
            await writeFile(temporary, writeStars(next), { mode: 0o600 });
            await rename(temporary, file);
          } catch {
            log({ event: "unsaved" }, "a starred idea couldn't be saved");
            return "unsaved" as const;
          }
        }
        held = next;
        return "saved" as const;
      });
      turn = run.catch(() => undefined);
      return run;
    },
  };
}
