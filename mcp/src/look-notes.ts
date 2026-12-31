import { createHash } from "node:crypto";
import { link, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { unseenCharacters } from "./unseen.js";

export const mostNoteBody = 300 * 1024;
export const noteCaps = { title: 80, bytes: 45_000, waiting: 10, anHour: 10 } as const;

const controlCharacters = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const secretShapes = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-ant-[A-Za-z0-9_-]{8}|\btskey-[A-Za-z0-9-]{8}|\bgh[pousr]_[A-Za-z0-9]{20}|\bgithub_pat_[A-Za-z0-9_]{20}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{10}|\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./;

const hidesSomething = (text: string): boolean => text.replace(/[\n\r\t\u200d\ufe0f]/g, "").search(unseenCharacters) !== -1;

export type NoteDrop = (title: string, text: string) => Promise<string>;

export function createNoteDrop(folder: string, now: () => number): NoteDrop {
  let taken: { name: string; at: number }[] = [];
  let last: Promise<unknown> = Promise.resolve();

  const drop: NoteDrop = async (title, text) => {
    const size = Buffer.byteLength(text);
    if (size > noteCaps.bytes) return `Not taken: the note is ${size} bytes and the most is ${noteCaps.bytes}. Nothing was cut or saved. Make it shorter, or split it into two notes.`;
    if (controlCharacters.test(title) || /[\r\n]/.test(title) || controlCharacters.test(text)) return "Not taken: it holds characters that aren't plain text. Nothing was saved.";
    if (!title.isWellFormed() || !text.isWellFormed()) return "Not taken: it holds a broken character. Nothing was saved.";
    if (hidesSomething(title) || hidesSomething(text)) return "Not taken: it holds characters that can't be seen, so Phil couldn't read all of it. Nothing was saved. Take those out and send it again.";
    if (secretShapes.test(title) || secretShapes.test(text)) return "Not taken: it holds something that looks like a password or key. Nothing was saved. Take that out and send it again.";
    const at = now();
    taken = taken.filter((one) => at - one.at < 60 * 60_000);
    const body = JSON.stringify({ title, text });
    const name = `${createHash("sha256").update(body).digest("hex").slice(0, 32)}.json`;
    const said = "Taken. The server puts it in the brain's inbox within about 5 minutes, unless it finds one of its own secrets in it. The Home Hub connector's get_health says how many are waiting, went in or were turned away. It isn't in the brain until Phil runs the merge.";
    if (taken.some((one) => one.name === name)) return said;
    if (taken.length >= noteCaps.anHour) return `Not taken: ${noteCaps.anHour} notes have come in the last hour, which is the most. Nothing was saved. Try again later.`;
    const spare = join(folder, `.${name}.new`);
    try {
      if ((await readdir(folder)).filter((one) => one.endsWith(".json")).length >= noteCaps.waiting) return `Not taken: ${noteCaps.waiting} notes are already waiting to go in, which is the most. Nothing was saved.`;
      await rm(spare, { force: true });
      await writeFile(spare, body, { mode: 0o600, flag: "wx" });
      await link(spare, join(folder, name)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "EEXIST") throw error;
      });
    } catch {
      return "Not taken: the server couldn't save it. Nothing was kept.";
    } finally {
      await rm(spare, { force: true }).catch(() => undefined);
    }
    taken.push({ name, at });
    return said;
  };

  return (title, text) => {
    const next = last.then(() => drop(title, text));
    last = next.catch(() => undefined);
    return next;
  };
}

export function buildNotes(drop: NoteDrop, asked: (tool: string) => void = () => undefined): McpServer {
  const server = new McpServer({ name: "home-hub-notes", version: "1.0.0" });
  server.registerTool(
    "add_brain_note",
    {
      title: "Leave a brain note",
      description: `Leaves one new note in the inbox of Phil's private notes (the brain), for Phil to merge. It only ever adds: it can't read, change or delete anything there. Use it only when Phil has asked for a brain note, with the whole note in the brain-note skill's shape as text and its title without the date. At most ${noteCaps.bytes} bytes; a longer one is refused, never cut. Never put a password or key in it.`,
      inputSchema: z.object({ title: z.string().trim().min(1).max(noteCaps.title), text: z.string().regex(/\S/).max(noteCaps.bytes * 4) }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ title, text }) => {
      asked("add_brain_note");
      const answer = await drop(title, text);
      return { content: [{ type: "text" as const, text: answer }], ...(answer.startsWith("Taken") ? {} : { isError: true }) };
    },
  );
  return server;
}
