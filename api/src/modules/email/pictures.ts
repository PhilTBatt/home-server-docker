import { randomBytes } from "node:crypto";
import { pictureType, type PictureType } from "../models/pictures.js";
import { fetchOutside, type OutsideLookup, type OutsideRequest } from "./outside.js";
import type { MailPicture } from "./types.js";
import type { EmailLog } from "./undo.js";

export const picturesMost = 12;
export const pictureMostBytes = 3 * 1024 * 1024;
export const picturesMostBytes = 12 * 1024 * 1024;
export const picturesHeldMostBytes = 36 * 1024 * 1024;
export const picturesAtOnce = 4;
export const pictureMs = 8_000;
export const picturesKeptMs = 5 * 60_000;
export const pictureIdPattern = /^[0-9a-f]{32}$/;
export const pictureAccept = "image/jpeg, image/png, image/gif, image/webp";

export type MailPictureType = PictureType | "image/gif";
export type ShownPicture = { id: string; alt: string };
export type HeldPicture = { type: MailPictureType; body: Buffer };
export type Pictures = { show(key: string, pictures: readonly MailPicture[], signal: AbortSignal): Promise<ShownPicture[]>; take(id: string): HeldPicture | null; clear(): void; tidy(): void; held(): { pictures: number; bytes: number } };

export function mailPictureType(body: Buffer): MailPictureType | null {
  const start = body.subarray(0, 6).toString("latin1");
  return start === "GIF87a" || start === "GIF89a" ? "image/gif" : pictureType(body);
}

type Kept = { key: string; until: number; bytes: number; shown: ShownPicture[]; bodies: Map<string, HeldPicture> };

export function createPictures(options: { guest: () => boolean; locked: () => boolean; lookup?: OutsideLookup; request?: OutsideRequest; now?: () => number; log?: EmailLog }): Pictures {
  const now = options.now ?? (() => Date.now());
  const shut = () => options.locked() || options.guest();
  const going = new Map<string, Promise<ShownPicture[]>>();
  let kept: Kept[] = [];
  let closing = new AbortController();

  function clear(): void {
    kept = [];
    closing.abort();
    closing = new AbortController();
  }

  function tidy(): void {
    if (shut()) return clear();
    kept = kept.filter((one) => one.until > now());
  }

  async function fetchAll(key: string, pictures: readonly MailPicture[], signal: AbortSignal): Promise<ShownPicture[]> {
    const mine = closing;
    const stop = AbortSignal.any([signal, mine.signal]);
    const wanted = [...new Map(pictures.map((one) => [one.address, one])).values()].slice(0, picturesMost);
    const got = new Map<number, HeldPicture>();
    let bytes = 0;
    let next = 0;
    const work = async () => {
      while (next < wanted.length && !stop.aborted) {
        const at = next;
        next += 1;
        const reply = await fetchOutside(wanted[at].address, { most: pictureMostBytes, ms: pictureMs, accept: pictureAccept, locked: shut, lookup: options.lookup, request: options.request, signal: stop });
        if (!reply.ok || reply.status !== 200 || bytes + reply.body.length > picturesMostBytes) continue;
        const type = mailPictureType(reply.body);
        if (type === null) continue;
        bytes += reply.body.length;
        got.set(at, { type, body: reply.body });
      }
    };
    await Promise.all(Array.from({ length: picturesAtOnce }, work));
    if (mine.signal.aborted || shut()) return [];
    const bodies = new Map<string, HeldPicture>();
    const shown = [...got].sort(([a], [b]) => a - b).map(([at, picture]) => {
      const id = randomBytes(16).toString("hex");
      bodies.set(id, picture);
      return { id, alt: wanted[at].alt };
    });
    if (shown.length > 0) kept = [...kept, { key, until: now() + picturesKeptMs, bytes, shown, bodies }];
    while (kept.reduce((sum, one) => sum + one.bytes, 0) > picturesHeldMostBytes) kept.shift();
    options.log?.({ email: "pictures", asked: wanted.length, shown: shown.length, bytes }, "an email's pictures were fetched, by his tap");
    return shown;
  }

  return {
    async show(key, pictures, signal) {
      tidy();
      const held = kept.find((one) => one.key === key);
      if (held !== undefined) return held.shown;
      const asked = going.get(key) ?? fetchAll(key, pictures, signal).finally(() => going.delete(key));
      going.set(key, asked);
      return asked;
    },
    take(id) {
      tidy();
      for (const one of kept) {
        const found = one.bodies.get(id);
        if (found !== undefined) return found;
      }
      return null;
    },
    clear,
    tidy,
    held: () => ({ pictures: kept.reduce((sum, one) => sum + one.bodies.size, 0), bytes: kept.reduce((sum, one) => sum + one.bytes, 0) }),
  };
}
