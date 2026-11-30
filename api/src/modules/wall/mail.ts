import type { SourceState } from "../beszel/types.js";
import type { MailRead } from "../google/gmail.js";
import type { GoogleAccountId } from "../google/settings.js";

export type MailPageAccount = { id: GoogleAccountId; label: string | null; state: "ok" | "failed" | "no-access"; unread: number | null };
export type MailPage = { kind: "mail"; source: SourceState; at: string | null; guest: boolean; accounts: MailPageAccount[] };

export function mailPage(read: MailRead, guest: boolean): MailPage {
  if (guest) return { kind: "mail", source: { state: "ok", why: null }, at: null, guest: true, accounts: [] };
  return { kind: "mail", source: read.source, at: read.at, guest: false, accounts: read.accounts.map((one) => ({ id: one.id, label: one.label, state: one.state, unread: one.state === "ok" ? one.unread : null })) };
}
