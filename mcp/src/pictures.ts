import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";

export const pictureFolder = "/wall-images";
export const pictureName = /^[a-z0-9-]{1,40}\.(png|jpe?g)$/;
export const mostPictureBytes = 1_500_000;
export const mostPictures = 2;

export const picturesOffWords = "Pictures aren't switched on on this hub (CANVAS_PICTURES, with MCP_CANVAS, in api/.env), so no file is read: leave out image parts and a step's image";
export const jarvisPicturesWords = "Jarvis doesn't send pictures: leave out image parts and a step's image";
export const badNameWords = "file must be a bare name in wall-images/: lowercase letters, digits and dashes, then .png, .jpg or .jpeg (like disk-week.png), never a path";
export const bothWords = "An image has file or data, never both: give file and this tool fills in data";
export const noFolderWords = "There's no wall-images folder for this tool to read: make it in the repo with mkdir wall-images, then restart Claude Code";

type Holder = { image: Record<string, unknown>; where: string };
type Filled = { envelope: Record<string, unknown> } | { refused: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function holders(envelope: Record<string, unknown>): Holder[] {
  const body = envelope.body;
  if (!isObject(body)) return [];
  const out: Holder[] = [];
  for (const name of ["parts", "beside"] as const) {
    const parts = body[name];
    if (!Array.isArray(parts)) continue;
    for (const [index, part] of parts.entries()) {
      if (!isObject(part)) continue;
      if (part.type === "image" && "file" in part) out.push({ image: part, where: `${name}[${index}]` });
      if (part.type === "steps" && Array.isArray(part.steps)) for (const [step, one] of part.steps.entries()) if (isObject(one) && isObject(one.image) && "file" in one.image) out.push({ image: one.image, where: `${name}[${index}], step ${step + 1}` });
    }
  }
  return out;
}

export function sniffed(bytes: Buffer): "image/png" | "image/jpeg" | null {
  if (bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

export async function readAll(path: string): Promise<Buffer | string> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const facts = await handle.stat();
    if (!facts.isFile()) return "isn't a plain file";
    if (facts.size > mostPictureBytes) return `is ${facts.size} bytes; a picture is at most ${mostPictureBytes}`;
    const bytes = Buffer.alloc(mostPictureBytes + 1);
    let got = 0;
    while (got < bytes.length) {
      const { bytesRead } = await handle.read(bytes, got, bytes.length - got, got);
      if (bytesRead === 0) break;
      got += bytesRead;
    }
    if (got > mostPictureBytes) return `is over ${mostPictureBytes} bytes`;
    return bytes.subarray(0, got);
  } finally {
    await handle.close();
  }
}

async function readPicture(folder: string, image: Record<string, unknown>, where: string): Promise<{ data: string; mime: string } | { refused: string }> {
  const file = image.file;
  if ("data" in image) return { refused: `${where}: ${bothWords}` };
  if (typeof file !== "string" || !pictureName.test(file)) return { refused: `${where}: ${badNameWords}` };
  const path = join(folder, file);
  let facts;
  try {
    facts = await lstat(path);
  } catch {
    return { refused: `${where}: there's no ${file} in wall-images/: copy it there first and check with ls wall-images/` };
  }
  if (facts.isSymbolicLink()) return { refused: `${where}: ${file} in wall-images/ is a link, and links are never followed: copy the picture itself there` };
  if (!facts.isFile()) return { refused: `${where}: ${file} in wall-images/ isn't a plain file` };
  if (facts.size > mostPictureBytes) return { refused: `${where}: ${file} is ${facts.size} bytes; a picture is at most ${mostPictureBytes}, so say it's too big and send nothing` };
  let bytes: Buffer | string;
  try {
    bytes = await readAll(path);
  } catch {
    return { refused: `${where}: ${file} in wall-images/ couldn't be read as a plain file` };
  }
  if (typeof bytes === "string") return { refused: `${where}: ${file} ${bytes}` };
  const mime = sniffed(bytes);
  if (mime === null) return { refused: `${where}: ${file} isn't a PNG or JPEG by its first bytes: only those two go on a card, never an SVG` };
  if (image.mime !== undefined && image.mime !== mime) return { refused: `${where}: ${file} is a ${mime === "image/png" ? "PNG" : "JPEG"}, but mime says something else: set mime to ${mime} or leave it out` };
  return { data: bytes.toString("base64"), mime };
}

export async function withPictures(envelope: Record<string, unknown>, folder: string | null, jarvis = false): Promise<Filled> {
  if (holders(envelope).length === 0) return { envelope };
  if (jarvis) return { refused: jarvisPicturesWords };
  if (folder === null) return { refused: picturesOffWords };
  const copy = structuredClone(envelope);
  const named = holders(copy);
  if (named.length > mostPictures) return { refused: `A card has at most ${mostPictures} pictures, and this one names ${named.length} files` };
  try {
    if (!(await lstat(folder)).isDirectory()) return { refused: noFolderWords };
  } catch {
    return { refused: noFolderWords };
  }
  for (const { image, where } of named) {
    const read = await readPicture(folder, image, where);
    if ("refused" in read) return read;
    delete image.file;
    image.mime = read.mime;
    image.data = read.data;
  }
  return { envelope: copy };
}
