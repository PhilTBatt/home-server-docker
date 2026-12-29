export function countWork() {
  const counts = { frames: 0, timers: 0, draws: 0, canvas: 0, pictures: 0 };
  const real = { frame: window.requestAnimationFrame.bind(window), later: window.setTimeout.bind(window), every: window.setInterval.bind(window) };
  const pens = new WeakMap();
  const busy = new Map();
  window.requestAnimationFrame = (run) => {
    counts.frames += 1;
    return real.frame(run);
  };
  window.setTimeout = (run, ms, ...more) => real.later(typeof run === "function" ? (...given) => (counts.timers += 1, run(...given)) : run, ms, ...more);
  window.setInterval = (run, ms, ...more) => real.every((...given) => (counts.timers += 1, run(...given)), ms, ...more);
  const draws = ["fill", "stroke", "fillRect", "strokeRect", "clearRect", "fillText", "strokeText", "drawImage", "putImageData"];
  const plain = Object.fromEntries(draws.map((name) => [name, CanvasRenderingContext2D.prototype[name]]));
  const nameOf = (canvas) => canvas.id || (canvas.dataset?.thumb === undefined ? (canvas.isConnected ? canvas.className || "canvas" : "kept off the page") : `thumb ${canvas.dataset.thumb}`);
  const sized = new Map();
  const on = () => {
    for (const name of draws) {
      const was = plain[name];
      CanvasRenderingContext2D.prototype[name] = function counted(...given) {
        counts.draws += 1;
        const known = pens.get(this) ?? { at: -1 };
        pens.set(this, known);
        const now = performance.now();
        const canvas = this.canvas;
        const key = nameOf(canvas);
        busy.set(key, (busy.get(key) ?? 0) + 1);
        if (now - known.at > 8) {
          sized.set(key, (sized.get(key) ?? 0) + 1);
          counts.canvas += 1;
        }
        known.at = now;
        return was.apply(this, given);
      };
    }
  };
  const off = () => Object.assign(CanvasRenderingContext2D.prototype, plain);
  const shownBy = (element) => {
    for (let one = element; one !== null; one = one.parentElement) {
      const style = getComputedStyle(one);
      if (style.display === "none" || style.opacity === "0") return false;
      if (one === element && style.visibility !== "visible") return false;
    }
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
  };
  const named = (element) => `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${typeof element.className === "string" && element.className !== "" ? `.${element.className.split(" ")[0]}` : ""}`;
  const long = [];
  new PerformanceObserver((list) => long.push(...list.getEntries().map((one) => one.duration))).observe({ type: "longtask", buffered: false });
  Object.defineProperty(window, "__work", {
    value: {
      on,
      off,
      take() {
        const given = { ...counts, busiest: [...busy].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, calls]) => ({ name, calls, times: sized.get(name) ?? 0 })) };
        for (const key of Object.keys(counts)) counts[key] = 0;
        busy.clear();
        sized.clear();
        return given;
      },
      async frames(ms) {
        long.length = 0;
        const gaps = [];
        const from = performance.now();
        let last = from;
        while (last - from < ms) {
          const at = await new Promise((done) => real.frame(() => done(performance.now())));
          gaps.push(at - last);
          last = at;
        }
        return { gaps, long: long.splice(0) };
      },
      facts() {
        const moving = document.getAnimations().filter((one) => one.playState === "running" && one.effect?.getComputedTiming().progress !== null);
        const targets = moving.map((one) => one.effect?.target).filter((one) => one instanceof Element);
        const canvases = [...document.querySelectorAll("canvas")];
        return {
          nodes: document.getElementsByTagName("*").length,
          canvases: canvases.length,
          unseenCanvases: canvases.filter((one) => !shownBy(one)).map((one) => `${named(one)} ${one.width}x${one.height}`),
          moving: targets.length,
          movingUnseen: targets.filter((one) => !shownBy(one)).map(named),
          step: JSON.parse(localStorage.getItem("home-hub-wall-look-step") ?? "null")?.step ?? 0,
          page: document.querySelector("#look-frame")?.innerText?.slice(0, 60).replaceAll("\n", " · ") ?? "",
        };
      },
    },
  });
}
