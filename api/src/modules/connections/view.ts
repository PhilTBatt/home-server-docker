import type { Config } from "../../config.js";
import type { ExpiryStatus } from "../expiry/checker.js";
import type { Connection, LimitPer } from "./list.js";
import { failWhys, type ConnectionStatus } from "./status.js";

export const expiryNearDays = 30;
export const limitNearShare = 0.8;

export type ConnectionState = "off" | "waiting" | "ok" | "failing";
export type ConnectionLimitView = { most: number; per: LimitPer; used: number; near: boolean };
export type ConnectionExpiryView = { daysLeft: number; overdue: boolean; near: boolean };
export type ConnectionRow = { id: string; name: string; switches: string[]; on: boolean; state: ConnectionState; lastOkAt: string | null; lastFailedAt: string | null; lastFailure: string | null; status: number | null; calls: number; failed: number; limit: ConnectionLimitView | null; expiry: ConnectionExpiryView | null; needsLook: boolean };
export type ConnectionCounts = { on: number; ok: number; failing: number; waiting: number; off: number; needsLook: number };
export type ExpiryRead = "ok" | "off" | "failed";
export type ConnectionsView = { since: string; at: string; allWorking: boolean; summary: string; counts: ConnectionCounts; unlisted: number; expiryList: ExpiryRead; connections: ConnectionRow[] };

function iso(at: number | null): string | null {
  return at === null ? null : new Date(at).toISOString();
}

export function expiryWords(connection: Connection): string[] {
  return [...(connection.expiry ?? [connection.id])].map((word) => word.toLowerCase());
}

export function expiryOf(connection: Connection, expiries: readonly ExpiryStatus[] | null): ConnectionExpiryView | null {
  if (expiries === null) return null;
  const words = expiryWords(connection);
  const found = expiries.filter((item) => words.some((word) => item.name.toLowerCase().includes(word))).sort((a, b) => a.daysLeft - b.daysLeft)[0];
  if (found === undefined) return null;
  return { daysLeft: found.daysLeft, overdue: found.overdue, near: found.overdue || found.daysLeft <= expiryNearDays };
}

const mostNamed = 3;

function namesOf(rows: readonly ConnectionRow[]): string {
  const all = rows.map((row) => row.name);
  const names = all.length > mostNamed + 1 ? [...all.slice(0, mostNamed), `${all.length - mostNamed} more`] : all;
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function waitingWords(on: number, waiting: number): string {
  if (waiting === on) return on === 1 ? "The one connection that's on hasn't been used since the hub started." : `None of the ${on} connections that are on has been used since the hub started.`;
  return `${on - waiting} of ${on} connections that are on ${on - waiting === 1 ? "is" : "are"} working, and ${waiting} ${waiting === 1 ? "hasn't" : "haven't"} been used since the hub started.`;
}

export function summaryOf(rows: readonly ConnectionRow[]): string {
  const on = rows.filter((row) => row.on);
  if (on.length === 0) return "No outside connection is switched on.";
  const failing = on.filter((row) => row.state === "failing");
  const looks = on.filter((row) => row.needsLook && row.state !== "failing");
  const waiting = on.filter((row) => row.state === "waiting");
  const first = failing.length === 0 && waiting.length > 0 ? waitingWords(on.length, waiting.length) : failing.length === 0 ? (on.length === 1 ? "The one connection that's on is working." : `All ${on.length} connections that are on are working.`) : `${failing.length} of ${on.length} connections that are on ${failing.length === 1 ? "isn't" : "aren't"} working: ${namesOf(failing)}.`;
  const look = looks.length === 0 ? "" : ` ${namesOf(looks)} ${looks.length === 1 ? "needs" : "need"} a look: a limit nearly used or a key near expiry.`;
  return `${first}${look}`;
}

export function connectionsView(status: ConnectionStatus, config: Config, expiries: readonly ExpiryStatus[] | null, expiryList: ExpiryRead, now: number): ConnectionsView {
  const rows: ConnectionRow[] = status.list.map((connection) => {
    const kept = status.kept(connection.id);
    const on = connection.on(config);
    const state: ConnectionState = !on ? "off" : kept === null || kept.last === null ? "waiting" : kept.last === "ok" ? "ok" : "failing";
    const used = status.used(connection.id, now);
    const limit = connection.limit === undefined ? null : { most: connection.limit.most, per: connection.limit.per, used, near: used >= connection.limit.most * limitNearShare };
    const expiry = expiryOf(connection, expiries);
    return {
      id: connection.id,
      name: connection.name,
      switches: [...connection.switches],
      on,
      state,
      lastOkAt: iso(kept?.lastOkAt ?? null),
      lastFailedAt: iso(kept?.lastFailedAt ?? null),
      lastFailure: kept?.why === null || kept?.why === undefined ? null : failWhys[kept.why],
      status: kept?.status ?? null,
      calls: kept?.calls ?? 0,
      failed: kept?.failed ?? 0,
      limit,
      expiry,
      needsLook: on && (state === "failing" || limit?.near === true || expiry?.near === true),
    };
  });
  const counts: ConnectionCounts = {
    on: rows.filter((row) => row.on).length,
    ok: rows.filter((row) => row.state === "ok").length,
    failing: rows.filter((row) => row.state === "failing").length,
    waiting: rows.filter((row) => row.state === "waiting").length,
    off: rows.filter((row) => row.state === "off").length,
    needsLook: rows.filter((row) => row.needsLook).length,
  };
  return { since: new Date(status.startedAt).toISOString(), at: new Date(now).toISOString(), allWorking: counts.failing === 0, summary: summaryOf(rows), counts, unlisted: status.unlisted(), expiryList, connections: rows };
}
