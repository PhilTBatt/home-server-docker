import { open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyPluginAsync } from "fastify";
import type { Config } from "../../config.js";
import { saveIdOf, saveKeyBad, saveKeyHeader, sentAgainMs } from "../../sent-again.js";
import { tidyText } from "../network/network.js";
import { londonTime } from "../notify/daily.js";

const inboxDir = "/memory/inbox";
const controlCharacters = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

type Note = {
  title: string;
  text: string;
  timed?: boolean;
};

export const mostTyped = 20_000;
export const mostTimedBytes = 45_000;

const noteSchema = {
  body: {
    type: "object",
    required: ["title", "text"],
    additionalProperties: false,
    properties: {
      title: { type: "string", minLength: 1, maxLength: 80 },
      text: { type: "string", maxLength: mostTimedBytes, pattern: "\\S" },
      timed: { type: "boolean" },
    },
  },
};

export async function countWaiting(dir = inboxDir): Promise<number> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => {
    throw new Error("Couldn't read the brain inbox");
  });
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md").length;
}

export const mostNoteDays = 12;

export async function inboxDays(dir = inboxDir, most = mostNoteDays): Promise<{ count: number; days: (string | null)[] }> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => {
    throw new Error("Couldn't read the brain inbox");
  });
  const names = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md").map((entry) => entry.name).sort();
  const days = names.slice(-most).map((name) => {
    const day = /^(\d{4}-\d{2}-\d{2})-/.exec(name)?.[1] ?? null;
    const time = day === null ? Number.NaN : Date.parse(`${day}T12:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? day : null;
  });
  return { count: names.length, days };
}

export const mostNamed = 40;
export type WaitingNote = { title: string; day: string | null };
export type WaitingNotes = { count: number; notes: WaitingNote[] };

export function noteNamed(file: string): WaitingNote {
  const match = /^(\d{4}-\d{2}-\d{2})-(?:\d{4}-)?(.+)\.md$/.exec(file);
  const words = tidyText((match?.[2] ?? file.replace(/\.md$/, "")).replace(/[-_]+/g, " "), 80);
  const title = words === "" ? "A note" : words.charAt(0).toUpperCase() + words.slice(1);
  return { title, day: match === null || !Number.isFinite(Date.parse(`${match[1]}T12:00:00Z`)) ? null : match[1] };
}

export async function notesWaiting(dir = inboxDir, most = mostNamed): Promise<WaitingNotes> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => {
    throw new Error("Couldn't read the brain inbox");
  });
  const names = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md").map((entry) => entry.name).sort().reverse();
  return { count: names.length, notes: names.slice(0, most).map(noteNamed) };
}

export function slugFor(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug === "" ? "note" : slug;
}

const notSaved = (code: unknown): Error => Object.assign(new Error("Couldn't save the note"), typeof code === "string" ? { code } : {});

export async function saveNote(dir: string, note: Note, now: Date, write: typeof writeFile = writeFile, again = false): Promise<string> {
  const at = note.timed === true ? `${now.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).replace(":", "")}-` : "";
  const base = `${londonTime(now).day}-${at}${slugFor(note.title)}`;
  for (let n = 1; n <= 50; n++) {
    const name = n === 1 ? `${base}.md` : `${base}-${n}.md`;
    try {
      await (await open(join(dir, name), "wx", 0o600)).close();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EEXIST") {
        if (again && (await readFile(join(dir, name), "utf8").catch(() => null)) === note.text) return name;
        continue;
      }
      throw notSaved(code);
    }
    try {
      await write(join(dir, name), note.text, { mode: 0o600 });
      return name;
    } catch (error) {
      await rm(join(dir, name), { force: true }).catch(() => {});
      throw notSaved((error as NodeJS.ErrnoException).code);
    }
  }
  throw new Error("Couldn't find a free name for the note");
}

export function createSentNotes(dir: string): (note: Note, own: string, now: Date) => Promise<string> {
  const sent = new Map<string, Note & { name: string; at: number }>();
  let last: Promise<unknown> = Promise.resolve();

  const keep = async (note: Note, own: string, now: Date): Promise<string> => {
    for (const [key, one] of sent) if (now.getTime() - one.at >= sentAgainMs) sent.delete(key);
    const before = sent.get(own);
    if (before?.title === note.title && before.text === note.text) return before.name;
    const name = await saveNote(dir, note, now, writeFile, true);
    sent.set(own, { ...note, name, at: now.getTime() });
    if (before !== undefined && before.name !== name && (await readFile(join(dir, before.name), "utf8").catch(() => null)) === before.text) await rm(join(dir, before.name)).catch(() => {});
    return name;
  };

  return (note, own, now) => {
    const next = last.then(() => keep(note, own, now));
    last = next.catch(() => undefined);
    return next;
  };
}

export const memory: FastifyPluginAsync<Pick<Config, "features"> & { inboxDir?: string; now?: () => Date }> = async (app, options) => {
  const dir = options.inboxDir ?? inboxDir;
  const now = options.now ?? (() => new Date());
  const sentNote = createSentNotes(dir);

  app.get("/inbox", async (_request, reply) => {
    if (!options.features.memoryInbox) return reply.code(404).send({ error: "The brain inbox is switched off" });
    return { waiting: await countWaiting(dir) };
  });

  app.post<{ Body: Note }>("/inbox", { schema: noteSchema, bodyLimit: 128 * 1024 }, async (request, reply) => {
    if (!options.features.memoryUpload) return reply.code(404).send({ error: "Note uploads are switched off" });
    if (controlCharacters.test(request.body.title) || controlCharacters.test(request.body.text)) {
      return reply.code(400).send({ error: "Notes must be plain text" });
    }
    const { title, text, timed } = request.body;
    if (timed === true ? Buffer.byteLength(text) > mostTimedBytes : text.length > mostTyped) {
      return reply.code(400).send({ error: timed === true ? `A note can be at most ${mostTimedBytes} bytes` : `body/text must NOT have more than ${mostTyped} characters` });
    }
    const key = request.headers[saveKeyHeader];
    const own = timed === true && typeof key === "string" && /^[0-9a-f]{32}$/.test(key) ? `timed ${key}` : saveIdOf(request, 32);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const note = { title, text, ...(timed === true ? { timed } : {}) };
    const saved = own === undefined ? await saveNote(dir, note, now()) : await sentNote(note, own, now());
    if (!options.features.memoryInbox) return reply.code(201).send({ saved });
    return reply.code(201).send({ saved, waiting: await countWaiting(dir) });
  });
};