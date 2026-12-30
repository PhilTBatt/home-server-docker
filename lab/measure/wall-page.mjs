import { launch } from "../page-check/cdp.mjs";
import { tokens } from "../week/settings.mjs";

function watchPage() {
  const seen = { asks: 0, heard: [], shown: [], told: [] };
  const stamp = () => performance.timeOrigin + performance.now();
  const ask = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const address = String(typeof input === "string" ? input : input.url);
    if (init?.method === "POST") seen.told.push({ at: stamp(), path: address.split("?")[0] });
    if (!address.startsWith("/api/wall/jarvis")) return ask(input, init);
    seen.asks += 1;
    const answer = await ask(input, init);
    seen.heard.push(stamp());
    return answer;
  };
  let waiting = false;
  const drawn = () => {
    if (waiting) return;
    waiting = true;
    const changed = stamp();
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        waiting = false;
        channel.port1.close();
        seen.shown.push({ changed, at: stamp() });
      };
      channel.port2.postMessage(0);
    });
  };
  window.__measure = {
    seen,
    async watch(selector, only) {
      for (let tries = 0; tries < 200 && document.querySelector(selector) === null; tries += 1) await new Promise((done) => setTimeout(done, 50));
      new MutationObserver(drawn).observe(document.querySelector(selector), only === undefined ? { subtree: true, childList: true, attributes: true, characterData: true } : { subtree: true, attributeFilter: only });
    },
  };
}

export async function openWall(origin, { width = 1280, height = 720 } = {}) {
  const { connection, close } = await launch([]);
  const { targetId } = await connection.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await connection.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params, wait) => connection.send(method, params, sessionId, wait);
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/London" });
  await send("Network.setCookie", { name: "wall_token", value: tokens.wall, url: origin, httpOnly: true, sameSite: "Strict" });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${watchPage})();` });
  await send("Page.navigate", { url: `${origin}/wall.html` }, 30_000);
  const run = async (expression, wait = 60_000) => {
    const got = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, wait);
    if (got.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${got.exceptionDetails.exception?.description ?? got.exceptionDetails.text}`);
    return got.result.value;
  };
  return { run, send, close, picture: async () => Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 72 }, 30_000)).data, "base64") };
}
