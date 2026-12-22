import type { Models } from "../models/models.js";
import type { FoundModel } from "./routes.js";

export function foundBy(models: Models): (ref: string) => Promise<FoundModel | null> {
  return async (ref) => {
    const last = models.last()?.results.find((one) => one.ref === ref);
    if (last !== undefined) return { title: last.title, author: last.author, licence: last.licence, link: last.link };
    const read = await models.details(ref);
    return read === null ? null : { title: read.title, author: read.author, licence: read.licence, link: read.link };
  };
}
