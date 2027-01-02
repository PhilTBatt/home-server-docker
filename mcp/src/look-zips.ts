import { createHash, randomBytes } from "node:crypto";
import { mkdir, open, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export const mostZipAsk = 16 * 1024;
export const dropPath = "/drop/";
export const zipCaps = { bytes: 8 * 1024 * 1024, waiting: 5, links: 5, anHour: 12, tries: 3, linkMs: 10 * 60_000, uploadMs: 120_000 } as const;

const ticketShape = /^[A-Za-z0-9_-]{43}$/;
const hostShape = /^[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){2,4}$/;

export type Parcel = { file: string; bytes: number; sha256: string; chat: string };
type Link = Parcel & { until: number; tries: number; busy: boolean; key: string };
type Upload = { status: number; say: string };

export type ZipDrop = {
  ask: (parcel: Parcel, host: string | undefined) => Promise<{ taken: boolean; say: string }>;
  knows: (path: string) => boolean;
  take: (path: string, request: IncomingMessage) => Promise<Upload>;
};

const hashed = (ticket: string): string => createHash("sha256").update(ticket).digest("hex");

export function createZipDrop(folder: string, now: () => number, keyNow: () => string, uploadMs: number = zipCaps.uploadMs): ZipDrop {
  const links = new Map<string, Link>();
  let given: number[] = [];

  const linkAt = (path: string): Link | undefined => {
    const key = keyNow();
    for (const [ticket, link] of links) if (!link.busy && (now() >= link.until || link.tries >= zipCaps.tries || link.key !== key)) links.delete(ticket);
    const ticket = path.startsWith(dropPath) ? path.slice(dropPath.length) : "";
    return key !== "" && ticketShape.test(ticket) ? links.get(hashed(ticket)) : undefined;
  };
  const waiting = async (): Promise<number> => (await readdir(folder)).filter((one) => one.endsWith(".zip")).length;
  const full = `Not taken: ${zipCaps.waiting} zips are already waiting for the server to check them, which is the most. Try again in 5 minutes.`;

  const save = async (link: Link, request: IncomingMessage): Promise<Upload> => {
    const spare = join(folder, `.${randomBytes(8).toString("hex")}.part`);
    const hash = createHash("sha256");
    let size = 0;
    let slow = false;
    const clock = setTimeout(() => {
      slow = true;
      request.destroy();
    }, uploadMs);
    try {
      await mkdir(folder, { recursive: true });
      if ((await waiting()) >= zipCaps.waiting) return { status: 429, say: full };
      const out = await open(spare, "wx", 0o600);
      try {
        for await (const part of request as AsyncIterable<Buffer>) {
          size += part.length;
          hash.update(part);
          await out.writeFile(part);
        }
      } finally {
        await out.close();
      }
      if (size !== link.bytes || hash.digest("hex") !== link.sha256) return { status: 422, say: "Not taken: it isn't the file the link was for, or not all of it came. Nothing was saved." };
      if (link.key !== keyNow()) return { status: 404, say: "" };
      const facts = join(folder, `${link.sha256}.json`);
      await writeFile(`${facts}.new`, JSON.stringify({ file: link.file, chat: link.chat }), { mode: 0o600 });
      await rename(`${facts}.new`, facts);
      await rename(spare, join(folder, `${link.sha256}.zip`));
      return { status: 201, say: `Arrived whole. Within about 5 minutes the server checks it and puts it in patches/, and Phil's phone says so. The Home Hub connector's get_repo lists what's in patches/, and get_health says if it was turned away and why. Nothing is applied until Phil does it.` };
    } catch {
      return { status: slow ? 408 : 500, say: slow ? "Not taken: it took too long. Nothing was saved." : "Not taken: it stopped part way, or the server couldn't save it. Nothing was kept." };
    } finally {
      clearTimeout(clock);
      await rm(spare, { force: true }).catch(() => undefined);
    }
  };

  return {
    async ask(parcel, host) {
      const at = now();
      linkAt("");
      given = given.filter((one) => at - one < 60 * 60_000);
      if (given.length >= zipCaps.anHour) return { taken: false, say: `No link: ${zipCaps.anHour} have been given in the last hour, which is the most. Try again later.` };
      if (links.size >= zipCaps.links) return { taken: false, say: `No link: ${zipCaps.links} are open already. Use one, or wait 10 minutes for them to run out.` };
      if (await stat(join(folder, `${parcel.sha256}.zip`)).then(() => true, () => false)) return { taken: true, say: "No link needed: that exact file is already here, waiting for the server to check it." };
      try {
        if ((await waiting()) >= zipCaps.waiting) return { taken: false, say: full };
      } catch {
        return { taken: false, say: "No link: the server couldn't read its folder for zips." };
      }
      const ticket = randomBytes(32).toString("base64url");
      links.set(hashed(ticket), { ...parcel, until: at + zipCaps.linkMs, tries: 0, busy: false, key: keyNow() });
      given.push(at);
      const known = host !== undefined && hostShape.test(host);
      const where = `${known ? `https://${host}` : ""}${dropPath}${ticket}`;
      return {
        taken: true,
        say: `${known ? "" : "The server couldn't tell its own address, so put this connector's own https address in front of the path.\n"}Send it within 10 minutes, and only to this one link, which takes this exact file once:\ncurl -sS -T ${parcel.file} ${where}\nIf the network here refuses that address, tell Phil this chat's environment has to allow it. Don't look for another way to send the file.`,
      };
    },
    knows: (path) => linkAt(path) !== undefined,
    async take(path, request) {
      const link = linkAt(path);
      if (link === undefined) return { status: 404, say: "" };
      if (request.method !== "PUT") return { status: 405, say: "Send the file with PUT (curl -T)." };
      if (link.busy) return { status: 409, say: "It's already being sent." };
      if (request.headers["content-length"] !== String(link.bytes)) return { status: 422, say: `Not taken: the link is for a file of ${link.bytes} bytes. Nothing was saved.` };
      link.busy = true;
      link.tries += 1;
      try {
        const done = await save(link, request);
        if (done.status === 201) for (const [key, one] of links) if (one.sha256 === link.sha256) links.delete(key);
        return done;
      } finally {
        link.busy = false;
      }
    },
  };
}

export function buildZips(drop: ZipDrop, host: string | undefined, asked: (tool: string) => void = () => undefined): McpServer {
  const server = new McpServer({ name: "home-hub-zips", version: "1.0.0" });
  server.registerTool(
    "send_zip",
    {
      title: "Send Phil a finished zip",
      description: `Gives a one-time link for putting one finished batch zip in the patches folder on Phil's server, where it waits for Phil. It can't apply anything, and can't change, replace or remove a zip that's there. Use it only for a batch Phil asked for, tested and packed by the hub-patches skill. Work out the file's size and sha256 first: the link takes that exact file and nothing else. At most ${zipCaps.bytes} bytes.`,
      inputSchema: z.object({
        file: z.string().regex(/^batch-[a-z0-9][a-z0-9-]{0,59}\.zip$/).describe("The file's name, like batch-tidy-lists.zip. A name used before is turned away, so a second try needs a new one."),
        bytes: z.number().int().min(1).max(zipCaps.bytes),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        chat: z.string().trim().regex(/^[ -~]{3,80}$/).describe("This chat's title, in plain letters, so Phil can see who sent it."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (parcel) => {
      asked("send_zip");
      const { taken, say } = await drop.ask(parcel, host);
      return { content: [{ type: "text" as const, text: say }], ...(taken ? {} : { isError: true }) };
    },
  );
  return server;
}
