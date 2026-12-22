import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { promisify } from "node:util";
import { crc32, inflateRaw } from "node:zlib";

export type ZipEntry = { name: string; bytes: number; packed: number; crc: number };
export type Zip = { entries(): ZipEntry[]; read(name: string, mostBytes: number): Promise<Buffer>; close(): Promise<void> };
export type ZipRefusal = "not a zip" | "cut short" | "too many" | "name" | "split" | "encrypted" | "method" | "big" | "size" | "crc" | "missing" | "folder" | "closed";

export const mostZipEntries = 2000;
export const mostZipName = 512;
export const mostDirectoryBytes = 4 * 1024 * 1024;

const endSign = 0x06054b50;
const locatorSign = 0x07064b50;
const end64Sign = 0x06064b50;
const centralSign = 0x02014b50;
const localSign = 0x04034b50;
const endBytes = 22;
const mostComment = 0xffff;
const all32 = 0xffffffff;
const all16 = 0xffff;
const inflate = promisify(inflateRaw);

export class ZipRefused extends Error {
  constructor(
    readonly why: ZipRefusal,
    words: string,
  ) {
    super(words);
  }
}

type Found = ZipEntry & { flags: number; method: number; at: number };

function big(buffer: Buffer, at: number): number {
  const value = buffer.readBigUInt64LE(at);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ZipRefused("not a zip", "a size in the archive is beyond anything real");
  return Number(value);
}

export function zipNameFits(name: string): boolean {
  return name.length >= 1 && name.length <= mostZipName && !/[\u0000-\u001f\u007f\\]/.test(name) && !name.startsWith("/") && !/^[A-Za-z]:/.test(name) && !name.includes("\ufffd") && !name.split("/").some((part) => part === ".." || part === ".");
}

function wide(extra: Buffer, wants: { bytes: boolean; packed: boolean; at: boolean }): { bytes?: number; packed?: number; at?: number } {
  let i = 0;
  while (i + 4 <= extra.length) {
    const id = extra.readUInt16LE(i);
    const size = extra.readUInt16LE(i + 2);
    if (i + 4 + size > extra.length) break;
    if (id === 1) {
      const field = extra.subarray(i + 4, i + 4 + size);
      const out: { bytes?: number; packed?: number; at?: number } = {};
      let k = 0;
      for (const key of ["bytes", "packed", "at"] as const) {
        if (!wants[key]) continue;
        if (k + 8 > field.length) throw new ZipRefused("not a zip", "an entry's large sizes are missing");
        out[key] = big(field, k);
        k += 8;
      }
      return out;
    }
    i += 4 + size;
  }
  if (wants.bytes || wants.packed || wants.at) throw new ZipRefused("not a zip", "an entry's large sizes are missing");
  return {};
}

export async function openZip(file: string, options: { mostEntries?: number } = {}): Promise<Zip> {
  const mostEntries = Math.min(options.mostEntries ?? mostZipEntries, mostZipEntries);
  let handle: FileHandle;
  try {
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    throw new ZipRefused("missing", "the archive can't be opened");
  }
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await handle.close();
  };

  async function readAt(at: number, length: number): Promise<Buffer> {
    if (closed) throw new ZipRefused("closed", "the archive has been closed");
    if (!Number.isSafeInteger(at) || !Number.isSafeInteger(length) || at < 0 || length < 0) throw new ZipRefused("not a zip", "the archive points outside itself");
    const buffer = Buffer.alloc(length);
    let got = 0;
    while (got < length) {
      const { bytesRead } = await handle.read(buffer, got, length - got, at + got);
      if (bytesRead === 0) throw new ZipRefused("cut short", "the archive ends before it should");
      got += bytesRead;
    }
    return buffer;
  }

  async function directory(): Promise<Found[]> {
    const found = await handle.stat();
    if (!found.isFile()) throw new ZipRefused("missing", "the archive isn't a plain file");
    const size = found.size;
    if (size < endBytes) throw new ZipRefused(size === 0 ? "cut short" : "not a zip", "that's too small to be an archive");
    const tailAt = Math.max(0, size - endBytes - mostComment);
    const tail = await readAt(tailAt, size - tailAt);
    let endAt = -1;
    for (let i = tail.length - endBytes; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === endSign && i + endBytes + tail.readUInt16LE(i + 20) === tail.length) {
        endAt = i;
        break;
      }
    }
    if (endAt < 0) throw new ZipRefused("not a zip", "no end of archive was found, so it isn't a zip or it was cut short");
    const end = tail.subarray(endAt, endAt + endBytes);
    let split = end.readUInt16LE(4) !== 0 || end.readUInt16LE(6) !== 0;
    let here = end.readUInt16LE(8);
    let count = end.readUInt16LE(10);
    let bytes = end.readUInt32LE(12);
    let at = end.readUInt32LE(16);
    let before = tailAt + endAt;
    const locatorAt = tailAt + endAt - 20;
    const locator = locatorAt >= 0 ? await readAt(locatorAt, 20) : null;
    if (locator !== null && locator.readUInt32LE(0) === locatorSign) {
      if (locator.readUInt32LE(4) !== 0 || locator.readUInt32LE(16) > 1) throw new ZipRefused("split", "an archive in several parts isn't read");
      const end64At = big(locator, 8);
      if (end64At + 56 > locatorAt) throw new ZipRefused("not a zip", "the archive points outside itself");
      const end64 = await readAt(end64At, 56);
      if (end64.readUInt32LE(0) !== end64Sign) throw new ZipRefused("not a zip", "the large archive's end isn't where it says");
      split = end64.readUInt32LE(16) !== 0 || end64.readUInt32LE(20) !== 0;
      here = big(end64, 24);
      count = big(end64, 32);
      bytes = big(end64, 40);
      at = big(end64, 48);
      before = end64At;
    } else if (count === all16 || bytes === all32 || at === all32) throw new ZipRefused("not a zip", "the large archive's end is missing");
    if (split || here !== count) throw new ZipRefused("split", "an archive in several parts isn't read");
    if (count > mostEntries) throw new ZipRefused("too many", `an archive here holds at most ${mostEntries} files`);
    if (bytes > mostDirectoryBytes || bytes < count * 46) throw new ZipRefused(bytes > mostDirectoryBytes ? "too many" : "not a zip", "the archive's list of files isn't a sensible size");
    if (at + bytes > before) throw new ZipRefused("not a zip", "the archive points outside itself");
    const list = await readAt(at, bytes);
    const entries: Found[] = [];
    const names = new Set<string>();
    let i = 0;
    for (let n = 0; n < count; n += 1) {
      if (i + 46 > list.length || list.readUInt32LE(i) !== centralSign) throw new ZipRefused("not a zip", "the archive's list of files is damaged");
      const nameLength = list.readUInt16LE(i + 28);
      const extraLength = list.readUInt16LE(i + 30);
      const commentLength = list.readUInt16LE(i + 32);
      const next = i + 46 + nameLength + extraLength + commentLength;
      if (next > list.length) throw new ZipRefused("not a zip", "the archive's list of files is damaged");
      const name = new TextDecoder("utf-8", { fatal: false }).decode(list.subarray(i + 46, i + 46 + nameLength));
      if (!zipNameFits(name)) throw new ZipRefused("name", "a file in the archive has a name that could leave its folder, or isn't plain");
      if (names.has(name)) throw new ZipRefused("name", "two files in the archive share a name");
      names.add(name);
      const raw = { packed: list.readUInt32LE(i + 20), bytes: list.readUInt32LE(i + 24), at: list.readUInt32LE(i + 42) };
      const more = wide(list.subarray(i + 46 + nameLength, i + 46 + nameLength + extraLength), { bytes: raw.bytes === all32, packed: raw.packed === all32, at: raw.at === all32 });
      const disk = list.readUInt16LE(i + 34);
      if (disk !== 0 && disk !== all16) throw new ZipRefused("split", "an archive in several parts isn't read");
      entries.push({ name, bytes: more.bytes ?? raw.bytes, packed: more.packed ?? raw.packed, crc: list.readUInt32LE(i + 16), flags: list.readUInt16LE(i + 8), method: list.readUInt16LE(i + 10), at: more.at ?? raw.at });
      i = next;
    }
    for (const entry of entries) if (entry.at + 30 + entry.packed > at) throw new ZipRefused("not a zip", "a file in the archive points outside it");
    return entries;
  }

  let entries: Found[];
  try {
    entries = await directory();
  } catch (error) {
    await close();
    if (error instanceof ZipRefused) throw error;
    throw new ZipRefused("not a zip", "the archive can't be read");
  }

  async function read(name: string, mostBytes: number): Promise<Buffer> {
    const entry = entries.find((one) => one.name === name);
    if (entry === undefined) throw new ZipRefused("missing", "the archive has no file of that name");
    if (name.endsWith("/")) throw new ZipRefused("folder", "that's a folder in the archive, not a file");
    if ((entry.flags & 0x2041) !== 0) throw new ZipRefused("encrypted", "a locked file in an archive isn't read");
    if (entry.method !== 0 && entry.method !== 8) throw new ZipRefused("method", "the file is packed in a way that isn't read here");
    if (!Number.isSafeInteger(mostBytes) || mostBytes < 0 || entry.bytes > mostBytes) throw new ZipRefused("big", `the file says it unpacks to more than ${mostBytes} bytes`);
    if (entry.method === 0 ? entry.packed !== entry.bytes : entry.packed > entry.bytes + Math.ceil(entry.bytes / 1000) + 64) throw new ZipRefused("size", "the file's packed size doesn't go with its size");
    const local = await readAt(entry.at, 30);
    if (local.readUInt32LE(0) !== localSign) throw new ZipRefused("not a zip", "the file isn't where the archive says");
    const from = entry.at + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
    const packed = await readAt(from, entry.packed);
    let out: Buffer;
    if (entry.method === 0) out = packed;
    else {
      try {
        out = await inflate(packed, { maxOutputLength: Math.max(1, entry.bytes) });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") throw new ZipRefused("size", "the file unpacks to more than it says");
        throw new ZipRefused("not a zip", "the file's packed bytes are damaged");
      }
    }
    if (out.length !== entry.bytes) throw new ZipRefused("size", "the file doesn't unpack to the size it says");
    if (crc32(out) >>> 0 !== entry.crc) throw new ZipRefused("crc", "the file's check doesn't match, so it's damaged");
    return out;
  }

  return {
    entries: () => entries.map(({ name, bytes, packed, crc }) => ({ name, bytes, packed, crc })),
    async read(name, mostBytes) {
      try {
        return await read(name, mostBytes);
      } catch (error) {
        if (error instanceof ZipRefused) throw error;
        throw new ZipRefused("not a zip", "the archive can't be read");
      }
    },
    close,
  };
}
