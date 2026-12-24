import assert from "node:assert/strict";
import { test } from "node:test";
import { actionQuestion, allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, isHubAction, needsHubYes, typeYes } from "./hub-tools.js";
import { changingTools, isChangingTool, oneWayTools } from "./journal.js";
import { restartActionTools, restartNames, restartReadTools } from "./restart-tools.js";
import { spokenYesAsk } from "./spoken-yes.js";

test("restarting an app is an action that always needs a yes, whatever the other settings say, only there with his actions on, and never undone", () => {
  assert.deepEqual([restartReadTools, restartActionTools], [["get_restarts"], ["restart_apps"]]);
  assert.ok(hubReadTools.includes("get_restarts") && !isChangingTool("get_restarts"));
  assert.ok(hubActionTools.includes("restart_apps") && isHubAction("restart_apps") && !hubNoYesTools.includes("restart_apps"));
  for (const server of [undefined, {}, { musicYes: "none" as const }, { musicYes: "all" as const }]) assert.equal(needsHubYes(server as Parameters<typeof needsHubYes>[0], "restart_apps", { apps: ["jellyfin"] }), true);
  assert.deepEqual([allowedHubTools(hubServerFor("t")).includes("restart_apps"), allowedHubTools(hubServerFor("t", true)).includes("restart_apps")], [false, true]);
  assert.ok(changingTools.includes("restart_apps") && oneWayTools.includes("restart_apps"));
});

test("he asks once, naming every app he'd restart, and never repeats one that isn't on the list", () => {
  assert.equal(actionQuestion("restart_apps", { apps: ["jellyfin"] }), `Jarvis wants to restart Jellyfin, which stops it for a minute. ${typeYes}`);
  assert.equal(actionQuestion("restart_apps", { apps: ["jellyfin", "qbittorrent", "kuma"] }), `Jarvis wants to restart Jellyfin, qBittorrent and Uptime Kuma, which stops each for a minute. ${typeYes}`);
  assert.equal(spokenYesAsk(actionQuestion("restart_apps", { apps: ["jellyfin", "qbittorrent"] })), "I want to restart Jellyfin and qBittorrent, which stops each for a minute. Say yes, go ahead, to let me.");
  for (const input of [{ apps: ["api"] }, { apps: ["jellyfin", "caddy"] }, { apps: ["toString"] }, { apps: ["jellyfin", "jellyfin"] }, { apps: [] }, { apps: "jellyfin" }, { apps: ["jellyfin"], also: "api" }, {}, null]) assert.equal(actionQuestion("restart_apps", input), `Jarvis wants to restart something the hub won't restart. ${typeYes}`, JSON.stringify(input));
  for (const his of ["api", "caddy", "adguard", "jarvis", "ears", "whisper", "openwakeword", "kokoro", "piper"]) assert.ok(!Object.hasOwn(restartNames, his), his);
});
