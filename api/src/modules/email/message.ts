import { cutWhole, lineBreaks, unseenCharacters } from "../../unseen.js";
import { decodeWords } from "../google/gmail.js";
import type { MailHeader } from "./types.js";

export const subjectMost = 400;
export const referencesMost = 20;
export const noSubject = "Re: your email";

const addressPattern = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?=.{4,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9-]{2,63}$/;
const messageIds = /<[\x21-\x3b\x3d\x3f-\x7e]{3,400}>/g;

export function oneAddress(text: string | null): string | null {
  return text !== null && addressPattern.test(text) && !text.includes("..") ? text : null;
}

export function headerNamed(headers: readonly MailHeader[], name: string): string | null {
  return headers.find((one) => one.name.toLowerCase() === name)?.value ?? null;
}

export function idsInHeader(value: string | null): string[] {
  return value === null ? [] : (value.slice(0, 40_000).match(messageIds) ?? []).filter((id) => id.includes("@"));
}

export function replySubject(headers: readonly MailHeader[]): string {
  const given = headerNamed(headers, "subject");
  const read = given === null ? "" : decodeWords(given.slice(0, 4_000)).replace(lineBreaks, " ").replace(unseenCharacters, "").replace(/\s+/g, " ").trim();
  const bare = cutWhole(read.replace(/^(?:re\s*:\s*)+/i, ""), subjectMost).trim();
  return bare === "" ? noSubject : `Re: ${bare}`;
}

export function threadHeaders(headers: readonly MailHeader[]): { inReplyTo: string | null; references: string[] } {
  const parent = idsInHeader(headerNamed(headers, "message-id"))[0] ?? null;
  if (parent === null) return { inReplyTo: null, references: [] };
  const before = idsInHeader(headerNamed(headers, "references"));
  const older = before.length > 0 ? before : idsInHeader(headerNamed(headers, "in-reply-to")).slice(0, 1);
  const all = [...new Set([...older.filter((id) => id !== parent), parent])];
  return { inReplyTo: parent, references: all.length <= referencesMost ? all : [all[0], ...all.slice(1 - referencesMost)] };
}

export function encodedSubject(subject: string): string {
  if (/^[\x20-\x7e]*$/.test(subject) && !subject.includes("=?") && subject.length <= 900) return subject;
  const words: string[] = [];
  let word = "";
  for (const { segment } of new Intl.Segmenter("en-GB", { granularity: "grapheme" }).segment(subject)) {
    for (const char of Buffer.byteLength(segment) > 42 ? [...segment] : [segment]) {
      if (Buffer.byteLength(word + char) > 42) {
        words.push(word);
        word = "";
      }
      word += char;
    }
  }
  return [...words, word].map((one) => `=?UTF-8?B?${Buffer.from(one, "utf8").toString("base64")}?=`).join("\r\n ");
}

function quotedLine(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 1) {
    const byte = bytes[at];
    const last = at === bytes.length - 1;
    const plain = (byte >= 0x21 && byte <= 0x7e && byte !== 0x3d) || ((byte === 0x20 || byte === 0x09) && !last);
    parts.push(plain ? String.fromCharCode(byte) : `=${byte.toString(16).toUpperCase().padStart(2, "0")}`);
  }
  const rows: string[] = [];
  let row = "";
  for (const part of parts) {
    if (row.length + part.length > 75) {
      rows.push(`${row}=`);
      row = "";
    }
    row += part === "." && row === "" ? "=2E" : part;
  }
  return [...rows, row].join("\r\n");
}

export function encodedBody(text: string): { encoding: "quoted-printable" | "base64"; body: string } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const bytes = Buffer.from(lines.join("\r\n"), "utf8");
  let odd = 0;
  for (const byte of bytes) if (byte > 0x7e) odd += 1;
  if (odd * 3 > bytes.length) return { encoding: "base64", body: (bytes.toString("base64").match(/.{1,76}/g) ?? []).join("\r\n") };
  return { encoding: "quoted-printable", body: lines.map(quotedLine).join("\r\n") };
}

export function mailDate(at: number): string {
  return new Date(at).toUTCString().replace("GMT", "+0000");
}

export type Written = { from: string; to: string; subject: string; text: string; at: number; messageId: string; inReplyTo: string | null; references: readonly string[] };

export function writeMessage(one: Written): string {
  if (oneAddress(one.from) === null || oneAddress(one.to) === null) throw new Error("an email needs one plain address each way");
  if (idsInHeader(one.messageId)[0] !== one.messageId || (one.inReplyTo !== null && idsInHeader(one.inReplyTo)[0] !== one.inReplyTo)) throw new Error("an email needs plain message ids");
  const { encoding, body } = encodedBody(one.text);
  const references = one.references.flatMap((id) => idsInHeader(id));
  const headers = [
    `From: ${one.from}`,
    `To: ${one.to}`,
    `Subject: ${encodedSubject(one.subject.replace(lineBreaks, " "))}`,
    `Date: ${mailDate(one.at)}`,
    `Message-ID: ${one.messageId}`,
    ...(one.inReplyTo === null ? [] : [`In-Reply-To: ${one.inReplyTo}`]),
    ...(references.length === 0 ? [] : [`References: ${references.join("\r\n ")}`]),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    `Content-Transfer-Encoding: ${encoding}`,
  ];
  return `${headers.join("\r\n")}\r\n\r\n${body}\r\n`;
}
