import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Drawer } from "./drawer.js";
import { sizeWordIn } from "./size-words.js";
import { findSized, mostSizes, sameName, sizeSays, SizesFileBad, SizesFull, type SizeBook, type Sized } from "./sizes.js";

export const sizeSayShape = { error: "Send { request } in at most 400 characters, like \"my battery box is 73 by 62 by 21 mm\", and { whole: true } to replace every size it has" };
export const noSuchSize = { error: "There's no saved size with that id" };
export const sizesNotSaved = { error: "The sizes couldn't be saved" };
export const sizesFileBad = { error: "The saved sizes can't be read, so nothing changes until api/data/part-sizes.json is fixed or removed" };
export const sizesFull = { error: `The hub holds ${mostSizes} sizes at most: forget one first` };

export type SizeReply = { did: "saved" | "told" | "unsure"; says: string; size: Sized | null } | { did: "unknown" };

const idPattern = /^[0-9a-f]{8}$/;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const listed = (words: readonly string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`);

export function whichSays(several: readonly Sized[]): string {
  return `Which one: ${listed(several.slice(0, 4).map((one) => `the ${one.name}`))}?`;
}

export type ShownSize = Sized & { says: string };

export function shownSizes(sizes: readonly Sized[]): ShownSize[] {
  return sizes.map((one) => ({ ...one, says: sizeSays(one) }));
}

export async function onSizeWords(book: SizeBook, drawer: Drawer, request: string, whole: boolean, at: Date): Promise<SizeReply> {
  const word = sizeWordIn(request);
  if (word === null) return { did: "unknown" };
  if (word.kind === "unsure") return { did: "unsure", says: word.says, size: null };
  if (word.kind === "save") {
    const name = (await drawer.view()).parts.find((one) => sameName(one.name, word.name))?.name ?? word.name;
    const { now, was } = await book.save(name, word.size, at, whole);
    const before = was === null || sizeSays(was) === sizeSays(now) ? "" : ` It was ${sizeSays(was)}.`;
    return { did: "saved", says: `Saved: ${now.name}, ${sizeSays(now)}.${before}`, size: now };
  }
  const view = await book.view();
  if (view.damaged === true) throw new SizesFileBad();
  const match = findSized(view.sizes, word.name);
  if (match === null) return { did: "unknown" };
  if ("several" in match) return { did: "unsure", says: whichSays(match.several), size: null };
  return { did: "told", says: `${match.found.name}: ${sizeSays(match.found)}.`, size: match.found };
}

export const sizeRoutes: FastifyPluginAsync<{ book: SizeBook; drawer: Drawer; now: () => Date }> = async (app, { book, drawer, now }) => {
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    if (error instanceof SizesFileBad) return reply.code(409).send(sizesFileBad);
    if (error instanceof SizesFull) return reply.code(409).send(sizesFull);
    app.log.warn({ partSizes: { step } }, "the sizes couldn't be saved");
    return reply.code(500).send(sizesNotSaved);
  };
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/", async () => {
    const view = await book.view();
    return { ...view, sizes: shownSizes(view.sizes) };
  });

  app.post("/say", { bodyLimit: 2048 }, async (request, reply) => {
    const body = request.body;
    if (!isObject(body) || Object.keys(body).some((key) => key !== "request" && key !== "whole") || typeof body.request !== "string" || body.request.trim() === "" || body.request.length > 400 || (body.whole !== undefined && typeof body.whole !== "boolean")) return reply.code(400).send(sizeSayShape);
    try {
      const said = await onSizeWords(book, drawer, body.request, body.whole === true, now());
      app.log.info({ partSizes: { did: said.did, id: said.did === "unknown" ? null : (said.size?.id ?? null), by: request.caller } }, "a thing's size was asked about or saved");
      return { ...said, sizes: shownSizes((await book.view()).sizes) };
    } catch (error) {
      return refused(reply, error, "say");
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!idPattern.test(request.params.id)) return reply.code(404).send(noSuchSize);
    try {
      if ((await book.remove(request.params.id)) === null) return reply.code(404).send(noSuchSize);
      app.log.info({ partSizes: { did: "gone", id: request.params.id, by: request.caller } }, "a thing's size was forgotten");
      return { sizes: shownSizes((await book.view()).sizes) };
    } catch (error) {
      return refused(reply, error, "remove");
    }
  });
};
