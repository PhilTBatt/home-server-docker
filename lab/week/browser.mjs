import { launch } from "../page-check/cdp.mjs";
import { installClock } from "./clock.mjs";

const longAsks = /\/api\/(wall\/(jarvis|wand|voice|glow|loudness|mirror)|talk\/|gadgets\/)/;

function pageClock(install, start, longSource, still) {
  const long = new RegExp(longSource);
  const clock = install(window, start);
  const frames = [];
  const later = window.setTimeout;
  window.setTimeout = (run, wait, ...more) => later(run, held && wait > 15 && wait < 100 ? 2_000 : wait, ...more);
  let held = true;
  let going = 0;
  const frame = window.requestAnimationFrame;
  let frameId = 0;
  window.requestAnimationFrame = (run) => {
    if (!held) return frame(run);
    frameId -= 1;
    frames.push({ id: frameId, run });
    return frameId;
  };
  const stopFrame = window.cancelAnimationFrame.bind(window);
  window.cancelAnimationFrame = (id) => {
    const at = frames.findIndex((one) => one.id === id);
    if (at >= 0) frames.splice(at, 1);
    else stopFrame(id);
  };
  const draw = () => {
    for (const one of frames.splice(0)) one.run(performance.now());
  };
  const ask = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const address = typeof input === "string" ? input : input.url;
    const counted = !long.test(address);
    if (counted) going += 1;
    const answer = ask(input, init);
    const over = () => {
      if (counted) going -= 1;
    };
    answer.then((response) => {
      const read = response.clone();
      read.arrayBuffer().then(over, over);
    }, over);
    return answer;
  };
  const channel = new MessageChannel();
  const turns = [];
  channel.port1.onmessage = () => turns.shift()?.();
  const turn = () => new Promise((done) => {
    turns.push(done);
    channel.port2.postMessage(0);
  });
  const settle = async (whole = false) => {
    if (going === 0 && !whole) return;
    await turn();
    for (let most = 0; going > 0 && most < 3000; most += 1) await new Promise((done) => clock.real.setTimeout(done, 1));
    await turn();
  };
  const seen = [];
  let bigClock = null;
  const write = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function fillTextSeen(words, ...more) {
    if (/^\d\d:\d\d$/.test(words) && Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 0) >= 150) bigClock = words;
    return write.call(this, words, ...more);
  };
  window.addEventListener("error", (event) => seen.push(`error: ${event.message} ${event.filename?.split("/").pop() ?? ""}:${event.lineno}`));
  window.addEventListener("unhandledrejection", (event) => seen.push(`unhandled: ${String(event.reason?.stack ?? event.reason).slice(0, 300)}`));
  window.addEventListener("securitypolicyviolation", (event) => seen.push(`policy: ${event.violatedDirective} ${event.blockedURI}`));
  Object.defineProperty(window, "__week", {
    value: {
      async advance(to, drawn = true) {
        await clock.advance(to, settle);
        if (drawn) draw();
        await settle(true);
        return clock.now();
      },
      live() {
        held = false;
        clock.run();
        draw();
      },
      still() {
        clock.hold();
        held = true;
        return clock.now();
      },
      settle: () => settle(true),
      async loaded(most) {
        const began = clock.real.perfNow();
        let quiet = 0;
        while (clock.real.perfNow() - began < most && quiet < 6) {
          await new Promise((done) => clock.real.setTimeout(done, 100));
          quiet = going === 0 && !/Loading\u2026|Loading\.\.\./.test(document.body.innerText) ? quiet + 1 : 0;
        }
        return going;
      },
      seen: () => seen.splice(0),
      facts: () => ({ timers: clock.timers(), timersBy: clock.timersBy(), nodes: document.getElementsByTagName("*").length, going }),
      clock: () => {
        for (const one of document.querySelectorAll("*")) {
          if (one.children.length > 0 || !/^\d\d:\d\d$/.test(one.textContent.trim())) continue;
          const box = one.getBoundingClientRect();
          if (box.width > 0 && box.top < innerHeight * 0.15 && box.right > innerWidth * 0.85) return one.textContent.trim();
        }
        return document.body.classList.contains("resting") ? (bigClock ?? "nothing") : null;
      },
      text: () => {
        const out = [];
        const walk = (node) => {
          if (node.nodeType === 3) {
            const words = node.textContent.replace(/\s+/g, " ").trim();
            if (words !== "") out.push(words);
            return;
          }
          if (node.nodeType !== 1 || ["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"].includes(node.tagName)) return;
          const style = getComputedStyle(node);
          if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return;
          const box = node.getBoundingClientRect();
          if (box.width > 0 && box.height > 0 && (box.right <= 0 || box.left >= innerWidth)) return;
          for (const child of node.childNodes) walk(child);
        };
        walk(document.body);
        return out;
      },
    },
  });
  if (!still) window.__week.live();
}

export async function openBrowser() {
  const { connection, close } = await launch(["--js-flags=--expose-gc", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required"]);
  const newPage = async ({ width, height, scale = 1, mobile = false, cookies, now, still = false, origin }) => {
    const { browserContextId } = await connection.send("Target.createBrowserContext");
    const { targetId } = await connection.send("Target.createTarget", { url: "about:blank", browserContextId, width, height });
    const { sessionId } = await connection.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params, wait) => connection.send(method, params, sessionId, wait);
    const notes = [];
    connection.on((message) => {
      if (message.sessionId !== sessionId) return;
      if (message.method === "Runtime.exceptionThrown") notes.push(`threw: ${(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text).slice(0, 400)}`);
      if (message.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(message.params.type)) notes.push(`console ${message.params.type}: ${message.params.args.map((one) => one.value ?? one.description ?? "").join(" ").slice(0, 300)}`);
    });
    await send("Runtime.enable");
    await send("Page.enable");
    await send("Performance.enable");
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
    await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/London" });
    await send("Emulation.setLocaleOverride", { locale: "en-GB" });
    if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
    for (const [name, value] of Object.entries(cookies)) await send("Network.setCookie", { name, value, url: origin, httpOnly: true, sameSite: "Strict" });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${pageClock})(${installClock}, ${now}, ${JSON.stringify(longAsks.source)}, ${still});` });
    const run = async (expression, wait = 60_000) => {
      const got = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, wait);
      if (got.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${got.exceptionDetails.exception?.description ?? got.exceptionDetails.text}`);
      return got.result.value;
    };
    return {
      go: (url) => send("Page.navigate", { url }, 30_000),
      run,
      notes: () => notes.splice(0),
      async picture(path, write) {
        const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 72 }, 30_000);
        write(path, Buffer.from(data, "base64"));
      },
      async heap() {
        await run("window.gc?.(), window.gc?.(), 0");
        const { metrics } = await send("Performance.getMetrics");
        const of = (name) => metrics.find((one) => one.name === name)?.value ?? 0;
        return { heapMb: Math.round(of("JSHeapUsedSize") / 1e5) / 10, nodes: of("Nodes"), listeners: of("JSEventListeners") };
      },
      async close() {
        await connection.send("Target.closeTarget", { targetId }).catch(() => undefined);
        await connection.send("Target.disposeBrowserContext", { browserContextId }).catch(() => undefined);
      },
    };
  };
  return { newPage, close };
}
