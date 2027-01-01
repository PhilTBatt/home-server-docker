import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { abilitiesFact, hubAbilityNames, hubSwitchedOn, whatHeCanDo, type AbilityConfig } from "./abilities.js";

const off: AbilityConfig = { hubActions: false, web: "off", wallPages: "off", brainQuestions: false, phone: false };
const on: AbilityConfig = { hubActions: true, web: "auto", wallPages: "on", brainQuestions: true, phone: true, pages: true, officeDays: true, dayOff: true, later: true, teach: true, research: true };
const everything = new Set(hubAbilityNames);

test("he only says he can do what's switched on, here and at the hub", () => {
  assert.deepEqual(whatHeCanDo(off, new Set()), ["how the server's doing: its health, alerts, backups, updates and what's running", "the weather", "which patches are waiting and what went in last, and putting things on his build list", "his print list: things to 3D print, adding to it, reading it and ticking them off as made", "a realistic picture or turning film of a model", "walking him through building a board, light strips, the door opener or whatever he's drawn, step by step", "his workshop log: what settings and filament he used for a print or a board he built, whether it worked, and which filament has worked best", "making a 3D model of a part he knows, like a spacer, free, and changing it"]);
  assert.deepEqual(whatHeCanDo(off, null), whatHeCanDo(off, new Set()), "with the hub unread, nothing is guessed");
  const all = whatHeCanDo(on, everything);
  assert.ok(all.length > 35, String(all.length));
  for (const [name, says] of [["spotify", "music on Spotify"], ["lists", "shopping and other lists"], ["findPhone", "ringing his phone when he's lost it"], ["talkPhoto", "looking at a photo he sends from his phone and answering about it"], ["talk", "listening to him think out loud on his phone for up to ten minutes and sorting it for him"]]) {
    assert.ok(all.includes(says), says);
    assert.ok(!whatHeCanDo(on, new Set(hubAbilityNames.filter((one) => one !== name))).includes(says), `without ${name}`);
  }
  assert.ok(!whatHeCanDo({ ...on, hubActions: false }, everything).some((one) => one.startsWith("downloads") || one.startsWith("running")), "nothing that changes things without his actions");
  assert.deepEqual([everything, new Set(hubAbilityNames.filter((one) => one !== "benchCamera")), null].map((hub) => whatHeCanDo(on, hub).filter((one) => one.startsWith("walking him through")).map((one) => one.includes("camera"))), [[true], [false], [false]], "he only says he can watch with the bench camera switched on");
  assert.ok(!whatHeCanDo({ ...on, web: "ask" }, everything).includes("looking something up on the web"));
  assert.ok(all.includes("making a film of how something works") && !whatHeCanDo(on, new Set(hubAbilityNames.filter((one) => one !== "explainerFilms"))).some((one) => one.startsWith("making a film")));
  const { research: _, ...withoutResearch } = on;
  assert.ok(all.includes("researching something properly in the background") && !whatHeCanDo(withoutResearch, everything).some((one) => one.startsWith("researching")));
  assert.ok(all.includes("explaining or changing the circuit open on his phone") && !whatHeCanDo({ ...on, hubActions: false }, everything).some((one) => one.includes("circuit")));
});

test("they're words he can say out loud, with no setting, tool or file in them", () => {
  for (const one of whatHeCanDo(on, everything)) assert.ok(!/[A-Z]{2,}_|_|`|"|\.(?:md|ts|env)\b/.test(one), one);
  const fact = abilitiesFact(whatHeCanDo(on, everything));
  assert.ok(fact.length < 3_450, String(fact.length));
  assert.ok(fact.includes("never read the whole list out") && fact.includes("Never say the name of a tool, a setting or a file out loud"));
});

test("every hub feature they depend on is one the hub can say is on", () => {
  const shown = readFileSync(new URL("../../api/src/modules/system/shown.ts", import.meta.url), "utf8");
  const config = readFileSync(new URL("../../api/src/config.ts", import.meta.url), "utf8");
  const features = config.slice(config.indexOf("export type Features = {"), config.indexOf("};", config.indexOf("export type Features = {")));
  for (const name of hubAbilityNames) assert.ok(features.includes(`  ${name}: boolean;`) || shown.includes(`  ${name}: (config: Config)`), name);
});

test("what's on at the hub is read once with his token, only the names he needs, and a hub that doesn't answer gives nothing", async () => {
  const seen: (string | undefined)[] = [];
  let status = 200;
  const server = createServer((request, response) => {
    seen.push(`${request.url} ${request.headers.authorization}`);
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ spotify: true, lists: false, trains: true, somethingElse: true, deals: "yes" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const signal = new AbortController().signal;
  assert.deepEqual([...((await hubSwitchedOn("t", signal, url)) ?? [])].sort(), ["spotify", "trains"]);
  assert.deepEqual(seen, ["/system/features Bearer t"]);
  status = 500;
  assert.equal(await hubSwitchedOn("t", signal, url), null);
  await new Promise((resolve) => server.close(resolve));
  assert.equal(await hubSwitchedOn("t", signal, url), null);
});

test("with the email reader on he offers what's in it and not his newest emails by sender, which he's no longer given; with it off it's as before", () => {
  const newest = "his newest emails, by who sent them and the subject";
  const reader = whatHeCanDo(off, new Set(["mail", "emailReader"]));
  assert.ok(reader.some((one) => one.includes("what matters in his email") && one.includes("he sends himself")) && !reader.includes(newest));
  assert.ok(whatHeCanDo(off, new Set(["mail"])).includes(newest));
  assert.ok(!whatHeCanDo(off, new Set(["mail"])).some((one) => one.includes("what matters")));
});
