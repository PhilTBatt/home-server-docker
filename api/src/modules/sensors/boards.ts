import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { unseenCharacters } from "../../unseen.js";

export const boardsFile = join(dataDir, "sensor-boards.json");
export const mostBoards = 16;
export const mostNameChars = 40;
export const boardIdPattern = /^[a-z0-9-]{1,24}$/;
export const boardRoles = ["room", "door", "window", "filament", "other"] as const;
export type BoardRole = (typeof boardRoles)[number];
export const tokenBytes = 32;
export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const hashPattern = /^[0-9a-f]{64}$/;
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export type Board = { id: string; name: string; role: BoardRole; addedAt: string; tokenAt: string };
type Kept = Board & { hash: string };
export type BoardsNote = (facts: { event: "bad store" | "not saved" | "added" | "token" | "removed"; count: number }, line: string) => void;
export type Added = { board: Board; token: string } | "taken" | "full" | "not saved";
export type Boards = {
  load(): Promise<void>;
  readable?(): boolean;
  list(): Board[];
  find(id: string): Board | null;
  add(ask: { id: string; name: string; role: BoardRole }, now: Date): Promise<Added>;
  reissue(id: string, now: Date): Promise<string | "unknown" | "not saved">;
  remove(id: string): Promise<"removed" | "unknown" | "not saved">;
  whose(token: string): string | null;
  watch(listener: (id: string) => void): void;
};

export function isBoardRole(value: unknown): value is BoardRole {
  return typeof value === "string" && (boardRoles as readonly string[]).includes(value);
}

export function tidyName(value: unknown): string | null {
  if (typeof value !== "string" || value.length > mostNameChars * 4) return null;
  const tidy = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  return tidy === "" || [...tidy].length > mostNameChars ? null : tidy;
}

export function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isKept(value: unknown): value is Kept {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = value as Record<string, unknown>;
  if (Object.keys(one).sort().join(",") !== "addedAt,hash,id,name,role,tokenAt") return false;
  if (typeof one.id !== "string" || !boardIdPattern.test(one.id) || tidyName(one.name) !== one.name || !isBoardRole(one.role)) return false;
  if (typeof one.hash !== "string" || !hashPattern.test(one.hash)) return false;
  return [one.addedAt, one.tokenAt].every((at) => typeof at === "string" && stamp.test(at) && Number.isFinite(Date.parse(at)));
}

export function readBoards(text: string): Kept[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (Object.keys(file).sort().join(",") !== "boards,v" || file.v !== 1 || !Array.isArray(file.boards) || file.boards.length > mostBoards) return null;
  if (!file.boards.every(isKept)) return null;
  const boards = file.boards as Kept[];
  if (new Set(boards.map((board) => board.id)).size !== boards.length || new Set(boards.map((board) => board.hash)).size !== boards.length) return null;
  return boards;
}

export function createBoards(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; newToken?: () => string; note?: BoardsNote } = {}): Boards {
  const file = options.file ?? boardsFile;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  const newToken = options.newToken ?? (() => randomBytes(tokenBytes).toString("base64url"));
  const listeners: ((id: string) => void)[] = [];
  let held: Kept[] = [];
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();

  const shown = (board: Kept): Board => ({ id: board.id, name: board.name, role: board.role, addedAt: board.addedAt, tokenAt: board.tokenAt });
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };
  const keep = async (next: Kept[]): Promise<boolean> => {
    if (damaged) return false;
    try {
      await save(file, `${JSON.stringify({ v: 1, boards: next })}\n`);
    } catch {
      options.note?.({ event: "not saved", count: held.length }, "the sensor boards couldn't be saved, so nothing was changed");
      return false;
    }
    held = next;
    return true;
  };

  return {
    async load() {
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        damaged = true;
        options.note?.({ event: "bad store", count: 0 }, "the sensor boards file couldn't be read, so no board's token is taken and none can be added until it's mended or removed");
        return;
      }
      const boards = readBoards(text);
      if (boards === null) {
        damaged = true;
        options.note?.({ event: "bad store", count: 0 }, "the sensor boards file couldn't be read, so no board's token is taken and none can be added until it's mended or removed");
        return;
      }
      held = boards;
    },
    readable: () => !damaged,
    list: () => held.map(shown),
    find(id) {
      const board = held.find((one) => one.id === id);
      return board === undefined ? null : shown(board);
    },
    add: (ask, now) => inTurn(async () => {
      if (held.some((board) => board.id === ask.id)) return "taken";
      if (held.length >= mostBoards) return "full";
      const token = newToken();
      const at = now.toISOString();
      const board: Kept = { id: ask.id, name: ask.name, role: ask.role, addedAt: at, tokenAt: at, hash: hashOf(token) };
      if (!(await keep([...held, board]))) return "not saved";
      options.note?.({ event: "added", count: held.length }, "a sensor board was added");
      return { board: shown(board), token };
    }),
    reissue: (id, now) => inTurn(async () => {
      if (!held.some((board) => board.id === id)) return "unknown";
      const token = newToken();
      if (!(await keep(held.map((board) => (board.id === id ? { ...board, hash: hashOf(token), tokenAt: now.toISOString() } : board))))) return "not saved";
      options.note?.({ event: "token", count: held.length }, "a sensor board was given a new token, and its old one stopped working");
      return token;
    }),
    remove: (id) => inTurn(async () => {
      if (!held.some((board) => board.id === id)) return "unknown";
      if (!(await keep(held.filter((board) => board.id !== id)))) return "not saved";
      options.note?.({ event: "removed", count: held.length }, "a sensor board was removed, and its token stopped working");
      for (const listener of listeners) listener(id);
      return "removed";
    }),
    whose(token) {
      const given = createHash("sha256").update(token).digest();
      let found: string | null = null;
      for (const board of held) if (timingSafeEqual(given, Buffer.from(board.hash, "hex"))) found = board.id;
      return found;
    },
    watch: (listener) => void listeners.push(listener),
  };
}
