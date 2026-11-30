import type { ConnectionCounts, ConnectionExpiryView, ConnectionLimitView, ConnectionState, ConnectionsView } from "../connections/view.js";

export type ConnectionsPageRow = { id: string; name: string; state: ConnectionState; switches: string[]; lastOkAt: string | null; lastFailedAt: string | null; lastFailure: string | null; limit: ConnectionLimitView | null; expiry: ConnectionExpiryView | null; needsLook: boolean };
export type ConnectionsPage = { kind: "connections"; guest: boolean; at: string | null; since: string | null; summary: string; counts: ConnectionCounts | null; rows: ConnectionsPageRow[] };

const order: Record<ConnectionState, number> = { failing: 0, waiting: 1, ok: 1, off: 2 };

export function connectionsPage(view: ConnectionsView, guest: boolean): ConnectionsPage {
  if (guest) return { kind: "connections", guest: true, at: null, since: null, summary: "", counts: null, rows: [] };
  const rows = view.connections
    .map((row, index) => ({ row, index }))
    .sort((a, b) => order[a.row.state] - order[b.row.state] || Number(b.row.needsLook) - Number(a.row.needsLook) || a.index - b.index)
    .map(({ row }) => ({ id: row.id, name: row.name, state: row.state, switches: row.switches, lastOkAt: row.lastOkAt, lastFailedAt: row.lastFailedAt, lastFailure: row.lastFailure, limit: row.limit, expiry: row.expiry, needsLook: row.needsLook }));
  return { kind: "connections", guest: false, at: view.at, since: view.since, summary: view.summary, counts: view.counts, rows };
}
