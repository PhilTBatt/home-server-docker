export const speedKept = 20;
export const mostSpeedPages = 24;
export const mostSpeedScreens = 3;
export const mostTaps = 12;
export const mostSwipes = 6;
export const mostPresses = 10;
export const speedEnds = ["done", "no wall", "no answer", "taken over", "stopped"] as const;
const mostMs = 60_000;
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export type SpeedEnd = (typeof speedEnds)[number];
export type Aim = { count: number; off: number; right: number; down: number };
export type Swipes = { count: number; degrees: number; turn: number };
export type PhoneSpeed = { wide: number; tall: number; fps: number; longestMs: number; tapMs: number | null; pingMs: number | null; secure: boolean; pads: number | null; taps: Aim | null; swipes: Swipes | null };
export type PhonePress = { n: number; startMs: number; backMs: number };
export type PageSpeed = { page: string; openMs: number | null; fps: number; longestMs: number; drawMs: number };
export type WallSince = { minutes: number; stalls: number; worstMs: number; page: string | null };
export type WallSpeed = { wide: number; tall: number; fps: number; longestMs: number; step: number; secure: boolean; pads: number | null; pages: PageSpeed[]; since: WallSince };
export type PressLegs = { from: "phone" | "pad"; count: number; startMs: number | null; toHubMs: number; hubMs: number; toWallMs: number; waitMs: number; wallMs: number; drawMs: number; totalMs: number; worstMs: number };
export type SpeedRun = { at: string; end: SpeedEnd; phone: PhoneSpeed | null; presses: PressLegs[]; walls: WallSpeed[] };
export type WallSays = { id: string; screen: number } & ({ here: true } | { n: number; waitMs: number; wallMs: number; drawMs: number } | { wall: WallSpeed });

type Fields = Record<string, unknown>;

function withKeys(value: unknown, keys: readonly string[]): Fields | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return Object.keys(value).sort().join(",") === [...keys].sort().join(",") ? (value as Fields) : null;
}

function whole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;
}

function tenths(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most && Math.abs(value * 10 - Math.round(value * 10)) < 1e-6;
}

const orNull = (value: unknown, good: (one: unknown) => boolean) => value === null || good(value);
const isMs = (value: unknown) => whole(value, 0, mostMs);
const isPads = (value: unknown) => whole(value, 0, 4);

function isAim(value: unknown): value is Aim {
  const one = withKeys(value, ["count", "off", "right", "down"]);
  return one !== null && whole(one.count, 1, mostTaps) && tenths(one.off, 0, 200) && tenths(one.right, -200, 200) && tenths(one.down, -200, 200);
}

function isSwipes(value: unknown): value is Swipes {
  const one = withKeys(value, ["count", "degrees", "turn"]);
  return one !== null && whole(one.count, 1, mostSwipes) && whole(one.degrees, 0, 180) && whole(one.turn, -180, 180);
}

export function isPhoneSpeed(value: unknown): value is PhoneSpeed {
  const one = withKeys(value, ["wide", "tall", "fps", "longestMs", "tapMs", "pingMs", "secure", "pads", "taps", "swipes"]);
  return one !== null && whole(one.wide, 1, 20_000) && whole(one.tall, 1, 20_000) && whole(one.fps, 0, 1_000) && isMs(one.longestMs) && orNull(one.tapMs, isMs) && orNull(one.pingMs, isMs) && typeof one.secure === "boolean" && orNull(one.pads, isPads) && orNull(one.taps, isAim) && orNull(one.swipes, isSwipes);
}

export function readPhonePresses(value: unknown): PhonePress[] | null {
  if (!Array.isArray(value) || value.length > mostPresses) return null;
  const good = value.every((each) => {
    const one = withKeys(each, ["n", "startMs", "backMs"]);
    return one !== null && whole(one.n, 1, 1_000) && isMs(one.startMs) && isMs(one.backMs);
  });
  return good && new Set(value.map((one: PhonePress) => one.n)).size === value.length ? (value as PhonePress[]) : null;
}

export function isWallSpeed(value: unknown, isPage: (id: string) => boolean): value is WallSpeed {
  const one = withKeys(value, ["wide", "tall", "fps", "longestMs", "step", "secure", "pads", "pages", "since"]);
  if (one === null || !whole(one.wide, 1, 20_000) || !whole(one.tall, 1, 20_000) || !whole(one.fps, 0, 1_000) || !isMs(one.longestMs) || !whole(one.step, 0, 3) || typeof one.secure !== "boolean" || !orNull(one.pads, isPads)) return false;
  const named = (page: unknown) => typeof page === "string" && isPage(page);
  const since = withKeys(one.since, ["minutes", "stalls", "worstMs", "page"]);
  if (since === null || !whole(since.minutes, 0, 1_000_000) || !whole(since.stalls, 0, 1_000_000) || !whole(since.worstMs, 0, 3_600_000) || !orNull(since.page, named)) return false;
  if (!Array.isArray(one.pages) || one.pages.length > mostSpeedPages) return false;
  const good = one.pages.every((each) => {
    const page = withKeys(each, ["page", "openMs", "fps", "longestMs", "drawMs"]);
    return page !== null && named(page.page) && orNull(page.openMs, isMs) && whole(page.fps, 0, 1_000) && isMs(page.longestMs) && isMs(page.drawMs);
  });
  return good && new Set(one.pages.map((page: PageSpeed) => page.page)).size === one.pages.length;
}

export function readWallSays(body: unknown, isPage: (id: string) => boolean): WallSays | null {
  const says = (keys: string[]) => {
    const one = withKeys(body, ["id", "screen", ...keys]);
    return one !== null && typeof one.id === "string" && /^[0-9a-f]{8}$/.test(one.id) && whole(one.screen, 1, 9_999) ? one : null;
  };
  if (says(["here"])?.here === true) return body as WallSays;
  const press = says(["n", "waitMs", "wallMs", "drawMs"]);
  if (press !== null && whole(press.n, 1, 1_000) && isMs(press.waitMs) && isMs(press.wallMs) && isMs(press.drawMs)) return body as WallSays;
  const wall = says(["wall"]);
  return wall !== null && isWallSpeed(wall.wall, isPage) ? (body as WallSays) : null;
}

function isLegs(value: unknown): value is PressLegs {
  const one = withKeys(value, ["from", "count", "startMs", "toHubMs", "hubMs", "toWallMs", "waitMs", "wallMs", "drawMs", "totalMs", "worstMs"]);
  const total = (ms: unknown) => whole(ms, 0, mostMs * 10);
  return one !== null && (one.from === "phone" || one.from === "pad") && whole(one.count, 1, 1_000) && orNull(one.startMs, isMs) && [one.toHubMs, one.hubMs, one.toWallMs, one.waitMs, one.wallMs, one.drawMs, one.totalMs, one.worstMs].every(total);
}

export function readSpeedRuns(text: string): SpeedRun[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const file = withKeys(value, ["v", "runs"]);
  if (file === null || file.v !== 1 || !Array.isArray(file.runs) || file.runs.length > speedKept) return null;
  const isName = (id: string) => /^[a-z]{1,20}$/.test(id);
  const good = file.runs.every((each) => {
    const run = withKeys(each, ["at", "end", "phone", "presses", "walls"]);
    return run !== null && typeof run.at === "string" && stamp.test(run.at) && (speedEnds as readonly unknown[]).includes(run.end) && orNull(run.phone, isPhoneSpeed) && Array.isArray(run.presses) && run.presses.length <= 2 && run.presses.every(isLegs) && Array.isArray(run.walls) && run.walls.length <= mostSpeedScreens && run.walls.every((wall) => isWallSpeed(wall, isName));
  });
  return good ? (file.runs as SpeedRun[]) : null;
}
