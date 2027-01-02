import { dealFiles } from "./files-day-deals.mjs";
import { homeFiles } from "./files-day-home.mjs";
import { keepDayAlive } from "./files-day-live.mjs";
import { lifeFiles } from "./files-day-life.mjs";
import { recordFiles } from "./files-day-record.mjs";
import { serverFiles } from "./files-day-server.mjs";
import { dayKit } from "./files-day-time.mjs";

export async function dayFiles(given) {
  const { now, put } = given;
  const before = new Date(now - 30 * 86_400_000).toISOString();
  put("/spotify/tokens.json", { refreshToken: "demo-spotify-refresh-token", scopes: ["user-read-playback-state", "user-modify-playback-state", "user-read-currently-playing"], signedInAt: before, refreshedAt: null });
  put("/google/tokens.json", { accounts: [{ id: "a", label: null, refreshToken: "demo-google-refresh-token", scopes: ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/gmail.modify"], signedInAt: before, refreshedAt: null }] });
  const kit = await dayKit(given);
  await lifeFiles(kit);
  await recordFiles(kit);
  await serverFiles(kit);
  await dealFiles(kit);
  await homeFiles(kit);
  if (Math.abs(now - Date.now()) < 60_000) keepDayAlive(put);
}
