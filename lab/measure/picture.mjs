import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { launch } from "../page-check/cdp.mjs";
import { checkHere, middle, readAsked, repo, startHub, startPages, tenth, wait, worst } from "./hub-up.mjs";
import { lines, slowLine } from "./slow-line.mjs";

const asked = readAsked(process.argv.slice(2));
checkHere();
const hubPage = (file) => import(pathToFileURL(join(repo, "hub", file)).href);
const { createLink } = await hubPage("drive-pretend-link.js");
const { createRobot } = await hubPage("drive-pretend-robot.js");
const { bootWord } = await hubPage("drive-shared.js");
const forMs = Number(asked.seconds ?? 12) * 1000;
const wide = Math.round(Number(asked.wide ?? 640));
const quality = Number(asked.quality ?? 0.55);

function watchPage() {
  const seen = [];
  const bitmaps = new WeakMap();
  const times = new WeakMap();
  const stamp = () => performance.timeOrigin + performance.now();
  const ask = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const answer = await ask(input, init);
    if (!/\/frame\?after=/.test(String(input)) || answer.status !== 200) return answer;
    const blob = answer.blob.bind(answer);
    answer.blob = async () => {
      const whole = await blob();
      const words = new TextDecoder("latin1").decode(await whole.slice(0, 64).arrayBuffer());
      times.set(whole, { took: Number(/taken (\d+\.\d+)/.exec(words)?.[1]), got: stamp(), bytes: whole.size });
      return whole;
    };
    return answer;
  };
  const make = window.createImageBitmap.bind(window);
  window.createImageBitmap = async (from, ...more) => {
    const picture = await make(from, ...more);
    if (times.has(from)) bitmaps.set(picture, times.get(from));
    return picture;
  };
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function drawSeen(picture, ...more) {
    const one = typeof picture === "object" ? bitmaps.get(picture) : undefined;
    if (one !== undefined) {
      bitmaps.delete(picture);
      const channel = new MessageChannel();
      channel.port1.onmessage = () => (channel.port1.close(), seen.push({ ...one, shown: stamp() }));
      requestAnimationFrame(() => channel.port2.postMessage(0));
    }
    return draw.call(this, picture, ...more);
  };
  window.__pictures = seen;
}

const hub = await startHub({ env: { DRIVE_MODE: "on" } });
await hub.tell("run");
const pages = await startPages(hub);
const pagesPort = Number(new URL(pages.origin).port);
const chrome = await launch([]);
const cookie = `hub_session=${hub.session}`;
const report = {};
try {
  const { targetId } = await chrome.connection.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await chrome.connection.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params, ms) => chrome.connection.send(method, params, sessionId, ms);
  const run = async (expression) => {
    const got = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, 60_000);
    if (got.exceptionDetails) throw new Error(got.exceptionDetails.exception?.description ?? got.exceptionDetails.text);
    return got.result.value;
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  const pictures = (await run(`(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: ${wide}, height: ${Math.round(wide * 0.75)} });
    const pen = canvas.getContext("2d");
    pen.scale(${wide / 640}, ${wide / 640});
    const made = [];
    for (let one = 0; one < 12; one += 1) {
      for (let spot = 0; spot < 900; spot += 1) {
        pen.fillStyle = "hsl(" + ((spot * 37 + one * 20) % 360) + " 45% " + (20 + (spot * 13) % 50) + "%)";
        pen.fillRect((spot * 97 + one * 9) % 640, (spot * 53) % 480, 34, 26);
      }
      made.push(canvas.toDataURL("image/jpeg", ${quality}).split(",")[1]);
    }
    return made;
  })()`)).map((one) => Buffer.from(one, "base64"));
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${watchPage})();` });
  const stamp = () => performance.timeOrigin + performance.now();
  for (const name of (asked.line ?? "good,bad").split(",")) {
    const line = { camera: await slowLine(pagesPort, lines[name]), screen: await slowLine(pagesPort, lines[name]) };
    const origin = `http://127.0.0.1:${line.screen.port}`;
    let taken = 0;
    const robot = createRobot({ boot: bootWord() });
    let ranAt = performance.now();
    const steps = setInterval(() => {
      const now = performance.now();
      robot.run(now - ranAt);
      ranAt = now;
    }, 20);
    const link = createLink({
      robot,
      take: async (eye) => {
        if (eye !== "robot") return null;
        const words = Buffer.from(`taken ${stamp().toFixed(3)}\0`, "latin1");
        const head = Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0, words.length + 2]);
        taken += 1;
        return new Uint8Array(Buffer.concat([head, words, pictures[taken % pictures.length].subarray(2)])).buffer;
      },
      fetch: (address, init) => fetch(`http://127.0.0.1:${line.camera.port}${address}`, { ...init, headers: { ...init.headers, cookie, origin: "https://hub.home", "sec-fetch-site": "same-origin" } }),
    });
    const started = await hub.ask("POST", "/drive/start", { cookie, origin: "https://hub.home", "sec-fetch-site": "same-origin" }, { robot: "pretend" });
    if (asked.loud !== undefined) process.stderr.write(`${JSON.stringify(started).slice(0, 400)}\n`);
    await send("Network.setCookie", { name: "hub_session", value: hub.session, url: origin, httpOnly: true, sameSite: "Strict" });
    await send("Page.navigate", { url: `${origin}/drive.html` }, 30_000);
    await wait(Number(asked.settle ?? 6000));
    await run("window.__pictures.length = 0, 0");
    const before = taken;
    const at = stamp();
    await wait(forMs);
    const over = (stamp() - at) / 1000;
    const seen = await run("window.__pictures");
    const ages = seen.map((one) => one.shown - one.took);
    const gaps = seen.slice(1).map((one, index) => one.shown - seen[index].shown);
    report[name] = { takenASecond: tenth((taken - before) / over), shownASecond: tenth(seen.length / over), cameraToScreenMs: { middle: tenth(middle(ages)), worst: tenth(worst(ages)) }, onTheScreenMs: { middle: tenth(middle(seen.map((one) => one.shown - one.got))), worst: tenth(worst(seen.map((one) => one.shown - one.got))) }, longestGapMs: tenth(worst(gaps)), pictureBytes: middle(seen.map((one) => one.bytes)) };
    if (asked.picture !== undefined) writeFileSync(`${asked.picture}-${name}.png`, Buffer.from((await send("Page.captureScreenshot", {}, 30_000)).data, "base64"));
    link.stop();
    clearInterval(steps);
    await hub.ask("POST", "/drive/stop", { cookie, origin: "https://hub.home", "sec-fetch-site": "same-origin" }, {});
    await wait(500);
    line.camera.close();
    line.screen.close();
  }
  process.stdout.write(`${JSON.stringify(report)}\n`);
} finally {
  await chrome.close();
  await pages.close();
  await hub.stop();
}
process.exit(0);
