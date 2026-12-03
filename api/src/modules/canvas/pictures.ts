import { cleanJpeg } from "../notebook/jpeg.js";
import { imagesOf, jpegFacts, pngFacts, type CardBody, type Part } from "./checks.js";
import { cleanPng } from "./png.js";

export type Picture = { mime: "image/png" | "image/jpeg"; bytes: Buffer; width: number; height: number };
export type Cleaned = { pictures: Picture[]; problems: string[]; stripped: number };

export const pictureNumbers = /^[01]$/;
export const versionPattern = /^[1-9][0-9]{0,14}$/;

export function cleanPictures(body: CardBody): Cleaned {
  const pictures: Picture[] = [];
  const problems: string[] = [];
  let stripped = 0;
  for (const { image, where } of imagesOf(body)) {
    const bytes = Buffer.from(image.data, "base64");
    const png = image.mime === "image/png";
    const facts = png ? pngFacts(bytes) : jpegFacts(bytes);
    const clean = facts === null ? null : png ? cleanPng(bytes, facts) : cleanJpeg(bytes);
    if (facts === null || clean === null || clean.width !== facts.width || clean.height !== facts.height) {
      problems.push(`${where}: the ${png ? "PNG" : "JPEG"} couldn't be read cleanly, so its hidden details couldn't be taken out; save it again as a plain ${png ? "PNG" : "JPEG"} and send it once more`);
      continue;
    }
    stripped += clean.dropped;
    pictures.push({ mime: png ? "image/png" : "image/jpeg", bytes: clean.bytes, width: clean.width, height: clean.height });
  }
  return { pictures, problems, stripped };
}

function mapImages(body: CardBody, change: (image: Record<string, unknown>, n: number) => Record<string, unknown>): CardBody {
  let n = 0;
  const next = (image: Record<string, unknown>): Record<string, unknown> => change(image, n++);
  const part = (one: Part): Part => {
    if (one.type === "image") return next(one) as Part;
    if (one.type !== "steps") return one;
    return { ...one, steps: (one.steps as Record<string, unknown>[]).map((step) => (step.image === undefined ? step : { ...step, image: next(step.image as Record<string, unknown>) })) };
  };
  return { ...body, parts: body.parts.map(part), ...(body.beside === undefined ? {} : { beside: body.beside.map(part) }) };
}

export function withoutData(body: CardBody): CardBody {
  return mapImages(body, (image) => Object.fromEntries(Object.entries(image).filter(([key]) => key !== "data")));
}

export function addressed(body: CardBody, pictures: Picture[], address: (n: number) => string): CardBody {
  if (pictures.length === 0) return body;
  return mapImages(body, (image, n) => ({ ...image, picture: address(n), width: pictures[n]?.width ?? 0, height: pictures[n]?.height ?? 0 }));
}

export function wallAddress(id: string, n: number, version: number): string {
  return `/wall/canvas/picture/${id}/${n}?v=${version}`;
}

export function phoneAddress(from: string, id: string, n: number, version: number): string {
  return `/canvas/picture/${from}/${id}/${n}?v=${version}`;
}
