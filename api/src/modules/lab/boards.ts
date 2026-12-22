import type { BoardRole } from "../sensors/boards.js";
import type { Readings } from "../sensors/reader.js";
import type { SensorParts } from "../sensors/setup.js";
import type { LabSettings } from "./settings.js";

export const labBoards: readonly { id: string; name: string; role: BoardRole }[] = [
  { id: "room", name: "Lab room", role: "room" },
  { id: "filament-box", name: "Lab filament box", role: "filament" },
  { id: "room-door", name: "Lab door", role: "door" },
  { id: "room-window", name: "Lab window", role: "window" },
];
export const labBoardEveryMs = 60_000;

export type LabPost = (headers: Record<string, string>, body: unknown) => Promise<number>;

export function labReadings(id: string, turn: number): Readings {
  const wave = Math.sin(turn / 10);
  if (id === "room") return { temp: Math.round((20.5 + wave * 1.5) * 10) / 10, humidity: Math.round((48 + wave * 4) * 10) / 10, motion: turn % 4 !== 3, light: turn % 20 < 12 ? 320 : 4 };
  if (id === "filament-box") return { temp: Math.round((21 + wave) * 10) / 10, humidity: Math.round((22 + wave * 3) * 10) / 10 };
  if (id === "room-door") return { open: turn % 15 === 7 };
  return { open: turn % 30 >= 20 && turn % 30 < 24 };
}

export async function startLabBoards(settings: LabSettings | undefined, parts: SensorParts | undefined, post: LabPost, options: { every?: number; now?: () => Date; log?: (facts: { boards: number; taken: number; turn: number }) => void } = {}): Promise<{ turn(): Promise<number>; stop(): void } | undefined> {
  if (settings === undefined || parts === undefined) return undefined;
  const now = options.now ?? (() => new Date());
  const tokens = new Map<string, string>();
  for (const board of labBoards) {
    if (parts.boards.find(board.id) === null) {
      const added = await parts.boards.add(board, now());
      if (typeof added === "object") tokens.set(board.id, added.token);
    } else {
      const token = await parts.boards.reissue(board.id, now());
      if (token !== "unknown" && token !== "not saved") tokens.set(board.id, token);
    }
  }
  let turns = 0;
  const started = now().getTime();
  const turn = async () => {
    let taken = 0;
    for (const [id, token] of tokens) {
      const status = await post({ authorization: `Bearer ${token}`, "x-forwarded-proto": "https" }, { v: 1, board: id, uptime: Math.max(0, Math.round((now().getTime() - started) / 1000)), readings: labReadings(id, turns) }).catch(() => 0);
      if (status === 204) taken++;
    }
    options.log?.({ boards: tokens.size, taken, turn: turns });
    turns++;
    return taken;
  };
  await turn();
  const timer = setInterval(() => void turn(), options.every ?? labBoardEveryMs);
  timer.unref();
  return { turn, stop: () => clearInterval(timer) };
}
