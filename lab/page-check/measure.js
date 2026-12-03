(async function (settings) {
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const luminance = (rgb) => {
    const part = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * part(rgb[0]) + 0.7152 * part(rgb[1]) + 0.0722 * part(rgb[2]);
  };
  const parse = (text) => {
    const match = /rgba?\(([^)]+)\)/.exec(text || "");
    if (!match) return null;
    const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { rgb: parts.slice(0, 3), alpha: parts.length > 3 ? parts[3] : 1 };
  };
  const backgroundOf = (element) => {
    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const colour = parse(getComputedStyle(node).backgroundColor);
      if (colour && colour.alpha > 0.5) return colour.rgb;
    }
    return [0, 0, 0];
  };
  const box = { width: innerWidth, height: innerHeight };

  const moving = new Map();
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (!target) continue;
      moving.set(target, (moving.get(target) || 0) + 1);
    }
  });
  const canvasPrints = () =>
    [...document.querySelectorAll("canvas")].map((canvas) => {
      try {
        return canvas.toDataURL().length + ":" + canvas.toDataURL().slice(-200);
      } catch {
        return "unreadable";
      }
    });
  const runningTargets = () => {
    const targets = new Set();
    for (const animation of document.getAnimations({ subtree: true })) {
      if (animation.playState !== "running") continue;
      const effect = animation.effect;
      const timing = effect && effect.getComputedTiming ? effect.getComputedTiming() : null;
      if (timing && timing.endTime !== Infinity && timing.localTime !== null && timing.localTime >= timing.endTime) continue;
      targets.add((effect && effect.target) || animation);
    }
    return targets;
  };

  const firstPrints = canvasPrints();
  observer.observe(document, { subtree: true, attributes: true, characterData: true, childList: true });
  const animated = new Set();
  for (let i = 0; i < 4; i += 1) {
    for (const target of runningTargets()) animated.add(target);
    await sleep(settings.watchMs / 4);
  }
  observer.disconnect();
  const lastPrints = canvasPrints();
  const movingCanvases = lastPrints.filter((print, index) => print !== firstPrints[index]).length;
  const busyElements = [...moving.entries()].filter(([element, count]) => count >= 3 && !animated.has(element)).length;
  const movingLayers = animated.size + movingCanvases + busyElements;

  if (settings.motionOnly) return { movingLayers, animated: animated.size, movingCanvases, busyElements };

  const page = document.scrollingElement || document.documentElement;
  const spills = page.scrollWidth > box.width + 1 || page.scrollHeight > box.height + 1;

  const rootBg = parse(getComputedStyle(document.documentElement).backgroundColor);
  const bodyBg = document.body ? parse(getComputedStyle(document.body).backgroundColor) : null;
  const shown = [rootBg, bodyBg].filter((one) => one && one.alpha > 0.5);
  const bright = shown.some((one) => luminance(one.rgb) > 0.05);

  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  let smallest = Infinity;
  let smallCount = 0;
  let textCount = 0;
  let lowContrast = 0;
  let svgText = 0;
  let worstContrast = Infinity;
  const smallSamples = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    if (!text) continue;
    const element = node.parentElement;
    if (!element || element.closest("script,style,noscript,title")) continue;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) < 0.15) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    if (rect.right < 0 || rect.bottom < 0 || rect.left > box.width || rect.top > box.height) continue;
    let size = parseFloat(style.fontSize);
    if (element instanceof SVGElement && element.getScreenCTM) {
      const ctm = element.getScreenCTM();
      if (ctm) size = size * Math.sqrt(Math.abs(ctm.a * ctm.d - ctm.b * ctm.c));
    }
    textCount += 1;
    if (size < smallest) smallest = size;
    if (size < settings.smallestTextPx - 0.5) {
      smallCount += 1;
      if (smallSamples.length < 5) smallSamples.push(`${Math.round(size)}px "${text.slice(0, 30)}"`);
    }
    const colour = element instanceof SVGElement ? null : parse(style.color);
    if (element instanceof SVGElement) svgText += 1;
    if (colour) {
      const fg = luminance(colour.rgb);
      const bg = luminance(backgroundOf(element));
      const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      if (ratio < worstContrast) worstContrast = ratio;
      if (ratio < settings.contrast) lowContrast += 1;
    }
  }

  return {
    movingLayers,
    animated: animated.size,
    movingCanvases,
    busyElements,
    domNodes: document.getElementsByTagName("*").length,
    spills,
    scroll: { width: page.scrollWidth, height: page.scrollHeight },
    bright,
    textCount,
    smallest: smallest === Infinity ? null : Math.round(smallest * 10) / 10,
    smallCount,
    smallSamples,
    lowContrast,
    svgText,
    worstContrast: worstContrast === Infinity ? null : Math.round(worstContrast * 100) / 100,
    controls: [...document.querySelectorAll("button, [role=button], input, select, a[href]")].length,
    canvases: document.querySelectorAll("canvas").length,
    reducedQuery: matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
})(__SETTINGS__);
