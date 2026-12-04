import { createReadStream } from "node:fs";

export const mostLineChars = 2_000;

export class UnreadableFile extends Error {
  constructor() {
    super("the council's file couldn't be read");
  }
}

export function encodingOf(start: Uint8Array): { label: string; skip: number } {
  if (start.length >= 2 && start[0] === 0xff && start[1] === 0xfe) return { label: "utf-16le", skip: 2 };
  if (start.length >= 2 && start[0] === 0xfe && start[1] === 0xff) return { label: "utf-16be", skip: 2 };
  if (start.length >= 3 && start[0] === 0xef && start[1] === 0xbb && start[2] === 0xbf) return { label: "utf-8", skip: 3 };
  return { label: "windows-1252", skip: 0 };
}

export async function* fileLines(file: string, most = mostLineChars): AsyncGenerator<string> {
  const stream = createReadStream(file);
  let decoder: TextDecoder | null = null;
  let rest = "";
  try {
    for await (const chunk of stream) {
      let bytes = chunk as Buffer;
      if (decoder === null) {
        const found = encodingOf(bytes);
        decoder = new TextDecoder(found.label, { ignoreBOM: true });
        bytes = bytes.subarray(found.skip);
      }
      const lines = (rest + decoder.decode(bytes, { stream: true })).split("\n");
      rest = lines.pop() ?? "";
      if (rest.length > most) throw new UnreadableFile();
      for (const line of lines) {
        if (line.length > most) throw new UnreadableFile();
        yield line.endsWith("\r") ? line.slice(0, -1) : line;
      }
    }
  } finally {
    stream.destroy();
  }
  if (decoder !== null) rest += decoder.decode();
  if (rest.length > most) throw new UnreadableFile();
  if (rest !== "") yield rest.endsWith("\r") ? rest.slice(0, -1) : rest;
}

export function csvFields(line: string): string[] | null {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  let wasQuoted = false;
  for (let at = 0; at < line.length; at++) {
    const char = line[at];
    if (quoted) {
      if (char === '"' && line[at + 1] === '"') {
        field += '"';
        at++;
      } else if (char === '"') quoted = false;
      else field += char;
      continue;
    }
    if (char === '"' && !wasQuoted && field.trim() === "") {
      quoted = true;
      wasQuoted = true;
      field = "";
      continue;
    }
    if (char === ",") {
      fields.push(field);
      field = "";
      wasQuoted = false;
      continue;
    }
    field += char;
  }
  if (quoted) return null;
  fields.push(field);
  return fields.map((one) => one.replace(/\u0000/g, "").trim());
}
