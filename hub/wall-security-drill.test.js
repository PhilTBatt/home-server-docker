// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSecurityPage, securityView } from "./wall-security.js";

const withDrill = /** @type {any} */ ({"kind":"security","quiet":true,"wrong":0,"look":3,"rings":[{"id":"internet","label":"Internet: no ports open","tone":"plain"},{"id":"tailscale","label":"Tailscale","tone":"plain"},{"id":"home","label":"Home network","tone":"plain"},{"id":"caddy","label":"Caddy \u00b7 https","tone":"good"},{"id":"tokens","label":"Tokens","tone":"good"},{"id":"networks","label":"Separate networks","tone":"good"}],"cards":[{"id":"ways","title":"Ways in","rows":[{"k":"From the internet","v":"Only Claude's page, if it's on","tone":"plain"},{"k":"From anywhere else","v":"Tailscale only","tone":"plain"},{"k":"Docker's ports at home","v":"53, 80, 443, 6881, 8096","tone":"plain"}],"look":false},{"id":"keys","title":"Keys","rows":[{"k":"Hub token \u00b7 everything","v":"Set","tone":"good"},{"k":"Wall token \u00b7 reads the wall","v":"Set","tone":"good"},{"k":"Login guard","v":"On","tone":"good"}],"look":false},{"id":"risky","title":"Risky settings, from the compose file","rows":[{"k":"Docker socket mounted","v":"beszel-agent","tone":"warn"},{"k":"The server's own network","v":"beszel-agent","tone":"warn"},{"k":"Privileged containers","v":"None","tone":"good"}],"look":true},{"id":"secrets","title":"Secrets","rows":[{"k":"The .env files","v":"Git ignores them","tone":"good"},{"k":"Every push","v":"Scanned for secrets","tone":"good"},{"k":"The repo","v":"Public, so it matters","tone":"plain"}],"look":false},{"id":"today","title":"Today","rows":[{"k":"Wrong tokens tried","v":"None","tone":"good"},{"k":"Wrong pairing codes","v":"None","tone":"good"},{"k":"Counting since","v":"midnight","tone":"plain"}],"look":false},{"id":"running","title":"Backups and running time","rows":[{"k":"Last backup","v":"03:30 \u00b7 today","tone":"good"},{"k":"Restore drill","v":"Failed \u00b7 Tue 1 Dec","tone":"warn"},{"k":"Server running since","v":"Fri 20 Nov, 10:00","tone":"plain"},{"k":"The hub running since","v":"Mon 30 Nov, 10:00","tone":"plain"}],"look":true}],"knocks":0});

test("the security page with BACKUP_DRILL on, as the API sends it, is accepted, and its backups card keeps all four rows", () => {
  assert.equal(isSecurityPage(withDrill), true);
  const running = securityView(withDrill).cards.find((card) => card.id === "running");
  assert.deepEqual(running?.rows.map((row) => row.k), ["Last backup", "Restore drill", "Server running since", "The hub running since"]);
  assert.deepEqual(running?.rows[1], { k: "Restore drill", v: "Failed \u00b7 Tue 1 Dec", tone: "warn" });
});

test("a fifth row in the backups card is still refused", () => {
  const five = structuredClone(withDrill);
  five.cards[5].rows.push({ k: "One more", v: "Too many", tone: "plain" });
  assert.equal(isSecurityPage(five), false);
});
