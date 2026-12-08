import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { pipeline } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { createInflateRaw } from "node:zlib";

export type ZipEntry = { name: string; method: number; packed: number; size: number; offset: number };

export const mostEntries = 200;
export const mostListBytes = 1024 * 1024;
export const mostLineChars = 20_000;

const endSignature = 0x06054b50;
const entrySignature = 0x02014b50;
const localSignature = 0x04034b50;
const endBytes = 22;
const mostCommentBytes = 65_535;
const tooBig = 0xffffffff;

function unreadable(): Error {
  return new Error("the timetable zip isn't one the hub can read");
}

export async function zipEntries(file: string): Promise<ZipEntry[]> {
  const handle = await open(file, "r");
  try {
    const { size } = await handle.stat();
    if (size < endBytes) throw new Error("the timetable download isn't a zip file");
    const tailLength = Math.min(size, endBytes + mostCommentBytes);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, size - tailLength);
    let at = -1;
    for (let index = tailLength - endBytes; index >= 0; index--) {
      if (tail.readUInt32LE(index) === endSignature) {
        at = index;
        break;
      }
    }
    if (at < 0) throw new Error("the timetable download isn't a zip file");
    const count = tail.readUInt16LE(at + 10);
    const listLength = tail.readUInt32LE(at + 12);
    const listAt = tail.readUInt32LE(at + 16);
    if (count > mostEntries || listLength > mostListBytes || listAt === tooBig || listAt + listLength > size) throw unreadable();
    const list = Buffer.alloc(listLength);
    await handle.read(list, 0, listLength, listAt);
    const entries: ZipEntry[] = [];
    let place = 0;
    for (let index = 0; index < count; index++) {
      if (place + 46 > listLength || list.readUInt32LE(place) !== entrySignature) throw unreadable();
      const flags = list.readUInt16LE(place + 8);
      const method = list.readUInt16LE(place + 10);
      const packed = list.readUInt32LE(place + 20);
      const unpacked = list.readUInt32LE(place + 24);
      const nameLength = list.readUInt16LE(place + 28);
      const extraLength = list.readUInt16LE(place + 30);
      const commentLength = list.readUInt16LE(place + 32);
      const offset = list.readUInt32LE(place + 42);
      if (place + 46 + nameLength > listLength) throw unreadable();
      const name = list.toString("utf8", place + 46, place + 46 + nameLength);
      if ((flags & 1) === 1 || packed === tooBig || unpacked === tooBig || offset === tooBig || offset + packed > size) throw unreadable();
      entries.push({ name, method, packed, size: unpacked, offset });
      place += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
  } finally {
    await handle.close();
  }
}

export function entryNamed(entries: ZipEntry[], name: string): ZipEntry | null {
  return entries.find((entry) => entry.name === name || entry.name.endsWith(`/${name}`)) ?? null;
}

async function dataStart(file: string, entry: ZipEntry): Promise<number> {
  const handle = await open(file, "r");
  try {
    const header = Buffer.alloc(30);
    const { bytesRead } = await handle.read(header, 0, 30, entry.offset);
    if (bytesRead < 30 || header.readUInt32LE(0) !== localSignature) throw unreadable();
    return entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  } finally {
    await handle.close();
  }
}

export async function* entryLines(file: string, entry: ZipEntry): AsyncGenerator<string> {
  if (entry.method !== 0 && entry.method !== 8) throw unreadable();
  if (entry.packed === 0) return;
  const start = await dataStart(file, entry);
  const raw = createReadStream(file, { start, end: start + entry.packed - 1 });
  const source = entry.method === 8 ? pipeline(raw, createInflateRaw(), () => {}) : raw;
  const decoder = new StringDecoder("utf8");
  let seen = 0;
  let rest = "";
  try {
    for await (const chunk of source) {
      const bytes = chunk as Buffer;
      seen += bytes.length;
      if (seen > entry.size) throw unreadable();
      const lines = (rest + decoder.write(bytes)).split("\n");
      rest = lines.pop() ?? "";
      if (rest.length > mostLineChars) throw unreadable();
      for (const line of lines) {
        if (line.length > mostLineChars) throw unreadable();
        yield line.endsWith("\r") ? line.slice(0, -1) : line;
      }
    }
  } finally {
    source.destroy();
    raw.destroy();
  }
  rest += decoder.end();
  if (rest.length > mostLineChars) throw unreadable();
  if (rest !== "") yield rest.endsWith("\r") ? rest.slice(0, -1) : rest;
}
