import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ownFiles } from "../../../hub/gadgets-pico.js";
import { buttons, limits, sticksKinds, stopWords, times } from "../../../hub/drive-shared.js";
import { makeKeys, startFront } from "./front.mjs";

const read = (file) => readFileSync(new URL(`../shared/${file}`, import.meta.url), "utf8");
const header = read("shared.h");
const code = read("shared.c");
const number = (name) => {
  const found = new RegExp(`#define ${name} ([^\\n]+)`).exec(header)?.[1];
  return found === undefined ? undefined : Function(`return ${found}`)();
};
const listed = (name) => {
  const from = code.slice(code.indexOf(name));
  return [...from.slice(from.indexOf("{"), from.indexOf("}")).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((one) => one[1]).filter((one) => one !== "");
};

test("the 3DS holds the hub's own numbers", () => {
  const same = { STICKS_EVERY_MS: times.sticksEveryMs, HAND_OVER_MS: times.handOverMs, LOOK_EVERY_MS: times.lookEveryMs, LOOK_WAIT_MS: times.lookWaitMs, PICTURE_WAIT_MS: times.pictureWaitMs, PICTURE_OLD_MS: times.pictureOldMs, PICTURE_FORGET_MS: times.pictureForgetMs, PICTURE_BYTES: limits.pictureBytes, ECHOES_MOST: limits.echoesMost, TOP_LEAST: limits.topLeast, TOP_MOST: limits.topMost };
  for (const [name, want] of Object.entries(same)) assert.equal(number(name), want, name);
  assert.ok(1000 / number("STICKS_LEAST_MS") <= limits.sticksASecond, "never faster than the hub takes");
  assert.equal(number("STICKS_REST_MS"), 500, "twice a second with nothing held");
});

test("the 3DS says the hub's own words for why it's stopped, and has its buttons", () => {
  assert.deepEqual(Object.fromEntries(listed("stop_names").map((name, i) => [name, listed("stop_words")[i]])), { ...stopWords });
  assert.deepEqual(Object.fromEntries([...header.matchAll(/button_(\w+) = (\d+)/g)].map((one) => [one[1], Number(one[2])])), { ...buttons });
  assert.ok(sticksKinds.includes("handheld"));
  assert.ok(read("sticks.c").includes('\\"kind\\":\\"handheld\\"'));
});

test("the 3DS knows every part of the pages' look but the two the hub leaves out for it", () => {
  const names = (text, from) => new RegExp(`${from}"(at,[a-z,]+)"`).exec(text)?.[1]?.split(",");
  const pages = names(readFileSync(new URL("../../../hub/drive-shared.js", import.meta.url), "utf8"), "const names = ");
  assert.deepEqual(names(read("look.c"), "json_only\\(&j, 0, "), pages?.filter((name) => name !== "live" && name !== "wiring"));
  assert.equal(pages?.includes("live") && pages.includes("wiring"), true);
});

test("the Gadgets page sends the key to the folder the app looks in", () => {
  const folder = /#define FOLDER "sdmc:\/([^"]+)"/.exec(read("../source/main.c"))?.[1];
  assert.equal(folder, "3ds/home-hub-drive");
  assert.ok(ownFiles.handheld.steps[0].includes(`the card's ${folder} folder`));
  assert.ok(read("screens.c").includes(`the card's ${folder} folder`));
});

test("no picture is ever written down: the only file the app writes is its own setting", () => {
  const files = ["app.c", "hub.c", "json.c", "key.c", "link.c", "look.c", "map.c", "paint.c", "picture.c", "screens.c", "settings.c", "shared.c", "sticks.c"].map((file) => [file, read(file)]);
  const writes = files.filter(([, text]) => /fopen\([^)]*"[wa]/.test(text) || /\bfwrite\(/.test(text)).map(([file]) => file);
  assert.deepEqual(writes, ["settings.c"]);
});

test("the certificate check can't be left out", () => {
  const link = read("link.c");
  assert.ok(link.includes("MBEDTLS_SSL_VERIFY_REQUIRED"));
  assert.equal(/VERIFY_NONE|VERIFY_OPTIONAL/.test(link), false);
  assert.ok(link.includes("mbedtls_ssl_set_hostname(&l->tls, l->key->hub)"));
  assert.equal(link.split("Authorization: Bearer").length, 2, "the key is written in one place");
});

const play = fileURLToPath(new URL("out/checked/play", import.meta.url));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function besideJarvis(t, headers) {
  registerHooks({
    resolve(specifier, context, next) {
      const typed = specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.endsWith(".ts") ? new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL) : null;
      return typed !== null && existsSync(typed) ? next(typed.href, context) : next(specifier, context);
    },
  });
  const { createSession } = await import(new URL("../../../api/src/modules/drive/session.ts", import.meta.url).href);
  const session = createSession();
  const folder = mkdtempSync(join(tmpdir(), "hub-3ds-jarvis-"));
  const heard = [];
  const hub = createServer(async (asked, answer) => {
    let body = "";
    for await (const part of asked) body += part;
    const sticks = asked.url === "/api/drive/sticks" ? JSON.parse(body) : null;
    if (sticks !== null) heard.push(sticks);
    const said = JSON.stringify(sticks === null ? session.look() : session.sticks("handheld-1", "3DS", sticks));
    answer.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(said), ...headers });
    answer.end(said);
  });
  await new Promise((done) => hub.listen(0, "127.0.0.1", done));
  const keys = makeKeys(join(folder, "keys"));
  const front = await startFront({ keys, to: `http://127.0.0.1:${hub.address().port}`, port: 0 });
  writeFileSync(join(folder, "home-hub-drive.json"), JSON.stringify({ v: 1, id: "handheld-1", hub: "hub.home", addresses: ["127.0.0.1"], port: front.port, relayPort: 8443, token: "handheld-1", root: keys.root }));
  let n = 0;
  let hisHand = true;
  session.start("real");
  const steady = setInterval(() => {
    n += 1;
    if (hisHand) session.sticks("jarvis", "Jarvis", { v: 1, boot: "0a0a0a0a", n, kind: "controller", go: n > 1, drive: n > 1 ? 0.4 : 0, slide: 0, spin: 0, buttons: 0 });
    session.robot("robot-1", "Robot", { v: 1, boot: "51d00c7a", n, got: 0, pretend: false, wheels: [0.2, 0.2], stopped: null, sweep: [], at: { x: 0, y: n, turn: 0 }, battery: null });
    session.tick();
  }, 50);
  const console3ds = spawn(play, [folder], { stdio: ["pipe", "pipe", "inherit"] });
  const waiting = [];
  createInterface({ input: console3ds.stdout }).on("line", (line) => waiting.shift()?.(JSON.parse(line)));
  t.after(async () => {
    clearInterval(steady);
    console3ds.kill();
    await front.stop();
    hub.close();
    rmSync(folder, { recursive: true, force: true });
  });
  const tell = (words) => console3ds.stdin.write(`${words}\n`);
  const state = () => new Promise((done) => {
    waiting.push(done);
    tell("state");
  });
  const until = async (what, good) => {
    let last;
    for (const end = Date.now() + 8000; Date.now() < end; await wait(30)) if (good((last = await state()))) return last;
    return assert.fail(`${what}: ${JSON.stringify(last)}`);
  };
  return { session, heard, tell, state, until, letHimGo: () => (hisHand = false) };
}

const built = { skip: existsSync(play) ? false : "bash handheld/3ds/test.sh builds the app it needs" };

test("while Jarvis drives, the 3DS says it's him, tells the hub of a press or a hold, and it's yours once he's let go and you hold again", built, async (t) => {
  const { session, heard, tell, state, until, letHimGo } = await besideJarvis(t, { "x-jarvis": "1" });
  const his = await until("Jarvis driving", (one) => one.on === 1 && one.driver === "Jarvis" && one.stopped === "");
  assert.deepEqual([his.trouble, his.yours, his.go], [0, 0, 0]);
  await wait(200);
  tell("x 1");
  await wait(120);
  tell("x 0");
  await wait(120);
  assert.ok(heard.some((one) => one.kind === "handheld" && one.buttons === buttons.swap && !one.go), "a press is told");
  tell("pad 0 150");
  tell("go 1");
  await until("held while he drives", (one) => one.go === 1 && heard.at(-1).go);
  assert.deepEqual([(await state()).yours, session.look().driver.id], [0, "jarvis"]);
  letHimGo();
  await until("told to let go first", (one) => one.stopped === "let-go" && one.soon === 1 && one.yours === 0);
  tell("go 0");
  await wait(200);
  tell("go 1");
  const mine = await until("taken over", (one) => one.yours === 1 && one.stopped === "");
  assert.deepEqual([mine.trouble, session.look().driver.id, session.look().driver.kind], [0, "handheld-1", "handheld"]);
});

test("a header the 3DS doesn't know changes nothing: the same look, the same connections, no trouble", built, async (t) => {
  const seen = [];
  for (const headers of [{}, { "x-jarvis": "1", "x-made-up": "a".repeat(200), "X-Frames": "9", "x-empty": "" }]) {
    const { until, state } = await besideJarvis(t, headers);
    await until("Jarvis driving", (one) => one.on === 1 && one.driver === "Jarvis" && one.sent > 1);
    await wait(600);
    const { trouble, mode, on, yours, go, stopped, top, robot, picture, note, links, driver } = await state();
    seen.push({ trouble, mode, on, yours, go, stopped, top, robot, picture, note, links, driver });
  }
  assert.deepEqual(seen[1], seen[0]);
  assert.deepEqual([seen[0].trouble, seen[0].driver, seen[0].links <= 3], [0, "Jarvis", true]);
});
