import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sessionsOn, testPhone, testSessions } from "../auth/test-phone.js";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import type { createPython } from "./micropython.js";
import type { PadAsks } from "../controls/asks.js";
import { createChores } from "../chores/chores.js";
import { createGadgets } from "./gadgets.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";

export const hubToken = "test-token-0123456789abcdef0123456789";
export const jarvisToken = "test-jarvis-token-0123456789abcdef01";
export const wallToken = "test-wall-token-0123456789abcdef0123";
export const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), API_TOKEN: hubToken, JARVIS_API_TOKEN: jarvisToken, QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
export const hub = { authorization: `Bearer ${hubToken}` };
export const jarvis = { authorization: `Bearer ${jarvisToken}` };
export const wall = { authorization: `Bearer ${wallToken}` };
export const phone = testPhone;
export const page = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
export const serverDoor = "172.30.0.1";
export const nets = () => [{ address: "172.30.0.5", netmask: "255.255.0.0" }];
export const overHttps = (token: string) => ({ authorization: `Bearer ${token}`, "x-forwarded-proto": "https", "x-forwarded-for": "192.168.50.7" });
export const fromServer = (token: string) => ({ authorization: `Bearer ${token}`, "x-forwarded-proto": "http", "x-forwarded-for": serverDoor });

export async function gadgetsApp(settings: Record<string, string> = {}, more: { noTrackpad?: true; dir?: string; locked?: boolean; choresDir?: string; now?: () => Date; root?: () => Promise<string | null>; room?: Parameters<typeof buildApp>[0]["room"]; wallNow?: () => number; wallMenuFile?: string; reminders?: Parameters<typeof buildApp>[0]["reminders"]; asks?: (asks: PadAsks) => void; python?: ReturnType<typeof createPython>; spotify?: Parameters<typeof buildApp>[0]["spotify"]; parts?: Partial<Parameters<typeof buildApp>[0]> } = {}) {
  const dir = more.dir ?? await mkdtemp(join(tmpdir(), "gadgets-app-"));
  const read = readConfig({ ...fewest, ...sessionsOn, ...settings, ...(more.locked === undefined ? {} : { LOCKDOWN: "on" }) });
  const config = more.noTrackpad === true ? { ...read, wall: { ...read.wall, trackpad: undefined } } : read;
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = more.locked === undefined ? undefined : createLockdown({ file: lockdownPath(dir) });
  await lockdown?.load();
  if (more.locked === true) await lockdown?.lock("phone", new Date());
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const app = await buildApp({ logger: false, ...(more.choresDir === undefined ? {} : { chores: createChores({ dir: more.choresDir }), restartDir: more.choresDir }), loginSessions: testSessions(), config, modes, lockdown, room: more.room, gadgets: { gadgets, file, nets, now: more.now, waitMs: 60, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json"), root: more.root, python: more.python, asks: more.asks }, sensorsFiles: { boards: join(dir, "sensor-boards.json"), readings: null }, pcFile: join(dir, "pc.json"), roomTwinFile: join(dir, "room-twin.json"), roomGadgetsFile: join(dir, "room-gadgets.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json"), speedFile: join(dir, "speed-checks.json"), pageFavouritesFile: join(dir, "wall-favourites.json"), wallMenuFile: more.wallMenuFile ?? join(dir, "wall-menu.json"), wallMissedFile: join(dir, "wall-missed.json"), ...(more.wallNow === undefined ? {} : { wallNow: more.wallNow }), ...(more.reminders === undefined ? {} : { reminders: more.reminders }), ...(more.spotify === undefined ? {} : { spotify: more.spotify }), ...more.parts });
  const join1 = async (name = "Sofa pad") => {
    const asked = (await app.inject({ method: "POST", url: "/gadgets/pair/ask", headers: hub, payload: { kind: "pad", name } })).json();
    await app.inject({ method: "POST", url: "/gadgets/pair/allow", cookies: phone, headers: page, payload: { ask: asked.ask } });
    const claimed = (await app.inject({ method: "POST", url: "/gadgets/pair/claim", headers: hub, payload: { ask: asked.ask, secret: asked.secret } })).json();
    return claimed as { token: string; id: string };
  };
  return { app, modes, lockdown, file, dir, gadgets, join: join1 };
}
