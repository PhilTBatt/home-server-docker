import { cutWhole } from "../../unseen.js";
import { decodeWords } from "../google/gmail.js";
import { checksOf, headersNamed, oneClickOf } from "./checks.js";
import { plainHost } from "./domains.js";
import { withoutEntities } from "./entities.js";
import { plainLine } from "./html.js";
import type { Head, MailHeader, RawMail } from "./types.js";

export const mostName = 80;
export const mostSubject = 200;
export const mostSnippet = 300;
const mostHeader = 100_000;
const mostReferences = 30;
const mostBoxes = 100;
const localPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const idPattern = /<[\x21-\x3b\x3d\x3f-\x7e]{1,200}@[\x21-\x3b\x3d\x3f-\x7e]{1,200}>/g;
const automaticSender = /^(?:(?:do[-._]?not|dont|no)[-._]?reply|mailer[-._]?daemon|postmaster|bounces?|notifications?|alerts?)(?:$|[-._+\d])|[-._+](?:do[-._]?not|no)[-._]?reply$/;

export type Mailbox = { name: string | null; address: string | null };

export function plainWords(value: string, most: number): string | null {
  const text = plainLine(value);
  if (text === "") return null;
  return text.length > most ? `${cutWhole(text, most - 1).trimEnd()}\u2026` : text;
}

export function addressOf(text: string): string | null {
  const plain = text.trim().toLowerCase();
  const at = plain.lastIndexOf("@");
  const local = plain.slice(0, at);
  if (at < 1 || at > 64 || !localPattern.test(local)) return null;
  const host = plainHost(plain.slice(at + 1));
  return host === null ? null : `${local}@${host}`;
}

export function mailboxesIn(value: string): Mailbox[] | null {
  const boxes: Mailbox[] = [];
  let name = "";
  let angle: string | null = null;
  let inside = false;
  let quoted = false;
  let wasQuoted = false;
  let depth = 0;
  let carried = false;
  const end = (last: boolean) => {
    if (carried && angle === null && !last) {
      name += ",";
      return;
    }
    const words = plainWords(decodeWords(name), mostName);
    if (angle !== null) boxes.push({ name: words, address: addressOf(angle) });
    else if (!wasQuoted && addressOf(name) !== null) boxes.push({ name: null, address: addressOf(name) });
    else if (words !== null && !last) {
      name += ",";
      carried = true;
      return;
    } else if (words !== null) boxes.push({ name: words, address: null });
    name = "";
    angle = null;
    wasQuoted = false;
    carried = false;
  };
  if (value.length > mostHeader) return null;
  for (let i = 0; i < value.length && boxes.length < mostBoxes; i += 1) {
    const char = value[i];
    if (quoted) {
      if (char === "\\" && i + 1 < value.length) {
        i += 1;
        name += value[i];
      } else if (char === '"') quoted = false;
      else name += char;
    } else if (depth > 0) {
      if (char === "\\") i += 1;
      else if (char === "(") depth += 1;
      else if (char === ")") depth -= 1;
    } else if (inside) {
      if (char === ">") inside = false;
      else if (char === "<") return null;
      else angle = `${angle ?? ""}${char}`;
    } else if (char === '"') {
      quoted = true;
      wasQuoted = true;
    } else if (char === "(") depth += 1;
    else if (char === "<") {
      if (angle !== null) return null;
      inside = true;
      angle = "";
    } else if (char === ",") end(false);
    else if (angle !== null && !/\s/.test(char)) return null;
    else if (angle === null) name += char;
  }
  if (boxes.length === mostBoxes) return boxes;
  if (inside || quoted) return null;
  end(true);
  return boxes;
}

function oneBox(headers: readonly MailHeader[], name: string): Mailbox {
  const values = headersNamed(headers, name);
  const boxes = values.length === 1 ? mailboxesIn(values[0]) : null;
  if (boxes === null) return { name: null, address: null };
  return boxes.length === 1 ? boxes[0] : { name: null, address: null };
}

export function sameBox(one: string, two: string): boolean {
  const plain = (address: string) => {
    const [local, host] = address.toLowerCase().split("@");
    return host === "gmail.com" || host === "googlemail.com" ? `${local.split("+")[0].replace(/\./g, "")}@gmail.com` : `${local}@${host}`;
  };
  return plain(one) === plain(two);
}

function first(headers: readonly MailHeader[], name: string): string {
  return headersNamed(headers, name)[0] ?? "";
}

export function headOf(raw: RawMail, own: string): Head {
  const { headers } = raw;
  const from = oneBox(headers, "from");
  const to = headersNamed(headers, "to").slice(0, 5).flatMap((value) => mailboxesIn(value) ?? []);
  const unsubscribe = first(headers, "list-unsubscribe");
  const precedence = first(headers, "precedence").trim().toLowerCase();
  const submitted = first(headers, "auto-submitted").trim().toLowerCase();
  const local = from.address?.split("@")[0] ?? "";
  const replyTo = oneBox(headers, "reply-to").address;
  const ids = first(headers, "references").slice(0, mostHeader).match(idPattern) ?? [];
  const kept = ids.length > mostReferences ? [ids[0], ...ids.slice(1 - mostReferences)] : ids;
  return {
    key: `${raw.account}-${raw.id}`,
    account: raw.account,
    id: raw.id,
    threadId: raw.threadId,
    at: raw.at,
    labels: [...raw.labels],
    name: from.name,
    address: from.address,
    domain: from.address === null ? null : from.address.slice(from.address.lastIndexOf("@") + 1),
    replyTo,
    ...(replyTo === null && first(headers, "reply-to").trim() !== "" ? { replyUnread: true } : {}),
    direct: to.some((one) => one.address !== null && sameBox(one.address, own)),
    subject: plainWords(decodeWords(first(headers, "subject").slice(0, 10_000)), mostSubject),
    snippet: plainWords(withoutEntities(raw.snippet.slice(0, 10_000)), mostSnippet) ?? "",
    messageId: first(headers, "message-id").slice(0, 1000).match(idPattern)?.[0] ?? null,
    references: kept.length === 0 ? null : kept.join(" "),
    list: headersNamed(headers, "list-id").length > 0 || unsubscribe.trim() !== "" || /^(?:bulk|list|junk)$/.test(precedence),
    automatic: (submitted !== "" && !submitted.startsWith("no")) || precedence === "auto_reply" || automaticSender.test(local),
    offersUnsubscribe: /<\s*(?:https?|mailto):/i.test(unsubscribe),
    oneClick: oneClickOf(headers),
    checks: checksOf(headers, from.address),
    mine: from.address !== null && sameBox(from.address, own),
  };
}
