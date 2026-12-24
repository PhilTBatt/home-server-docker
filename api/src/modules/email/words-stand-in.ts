import { headOf } from "./head.js";
import type { Head, MailHeader, MailPart, RawMail } from "./types.js";

export const ownAddress = "me@example.com";
export const madeAt = Date.parse("2026-12-20T09:00:00Z");

export type Made = { from?: string; to?: string; subject?: string; snippet?: string; checks?: "pass" | "fail" | "none"; list?: boolean; headers?: MailHeader[]; labels?: string[]; at?: number; root?: MailPart | null };

export function results(domain: string, result = "pass"): MailHeader {
  return { name: "Authentication-Results", value: `mx.google.com;\r\n       dkim=${result} header.i=@${domain} header.s=s1 header.b=AbCd1234;\r\n       spf=${result} (google.com: domain of bounce@${domain} designates 192.0.2.10 as permitted sender) smtp.mailfrom=bounce@${domain};\r\n       dmarc=${result} (p=REJECT sp=REJECT dis=NONE) header.from=${domain}` };
}

export function madeMail(made: Made): RawMail {
  const from = made.from ?? "Corner Shop <hello@shop.example>";
  const domain = /@([^\s<>@]+?)>?\s*$/.exec(from)?.[1] ?? "shop.example";
  const headers: MailHeader[] = [
    ...(made.checks === "none" ? [] : [results(domain, made.checks ?? "pass")]),
    { name: "From", value: from },
    { name: "To", value: made.to ?? ownAddress },
    { name: "Subject", value: made.subject ?? "Hello" },
    { name: "Message-ID", value: "<one@shop.example>" },
    ...(made.list === true ? [{ name: "List-Unsubscribe", value: "<https://shop.example/stop?u=1>" }] : []),
    ...(made.headers ?? []),
  ];
  return { account: "a", id: "19b4c0d2e1f0a9b8", threadId: "19b4c0d2e1f0a9b8", labels: made.labels ?? ["INBOX", "UNREAD"], at: made.at ?? madeAt, snippet: made.snippet ?? "", headers, root: made.root ?? null };
}

export function madeHead(made: Made): Head {
  return headOf(madeMail(made), ownAddress);
}

export function leaf(mimeType: string, text: string | Uint8Array, extra: Partial<MailPart> = {}): MailPart {
  const bytes = typeof text === "string" ? Buffer.from(text, "utf8") : Buffer.from(text);
  return { partId: "0", mimeType, filename: "", headers: [{ name: "Content-Type", value: `${mimeType}; charset="UTF-8"` }], size: bytes.length, data: bytes.toString("base64url"), attachmentId: null, parts: [], ...extra };
}

export function holder(mimeType: string, parts: MailPart[]): MailPart {
  return { partId: "", mimeType, filename: "", headers: [{ name: "Content-Type", value: `${mimeType}; boundary="b1"` }], size: 0, data: null, attachmentId: null, parts };
}

export function cpuMs(work: () => void): number {
  const before = process.cpuUsage();
  work();
  const used = process.cpuUsage(before);
  return (used.user + used.system) / 1000;
}
