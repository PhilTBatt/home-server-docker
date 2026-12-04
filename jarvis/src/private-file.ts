import { appendFile, chmod, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const lookUpLogCap = 1_000_000;

const turns = new Map<string, Promise<unknown>>();

export function inTurn<T>(file: string, job: () => Promise<T>): Promise<T> {
  const run = (turns.get(file) ?? Promise.resolve()).then(() => job());
  const settled = run.catch(() => undefined);
  turns.set(file, settled);
  void settled.then(() => {
    if (turns.get(file) === settled) turns.delete(file);
  });
  return run;
}

export function newestWithin(lines: string[], bytes: number): string[] {
  let start = lines.length;
  let used = 0;
  while (start > 0) {
    const next = used + Buffer.byteLength(lines[start - 1]) + 1;
    if (next > bytes) break;
    used = next;
    start -= 1;
  }
  return lines.slice(start);
}

async function appendNow(file: string, text: string, capBytes?: number): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  if (capBytes !== undefined) {
    const size = await stat(file).then(
      (found) => found.size,
      () => 0,
    );
    if (size > 0 && size + Buffer.byteLength(text) > capBytes) {
      const lines = (await readFile(file, "utf8")).split("\n").filter((line) => line !== "");
      const kept = newestWithin(lines, Math.floor(capBytes / 2));
      const trimmed = `${file}.trim`;
      await writeFile(trimmed, kept.length === 0 ? "" : `${kept.join("\n")}\n`, { mode: 0o600 });
      await rename(trimmed, file);
    }
  }
  await appendFile(file, text, { mode: 0o600 });
  await chmod(file, 0o600);
}

export function appendPrivate(file: string, text: string, capBytes?: number): Promise<void> {
  return inTurn(file, () => appendNow(file, text, capBytes));
}
