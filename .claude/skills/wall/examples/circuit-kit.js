const circuit = (() => {
  const space = "http://www.w3.org/2000/svg";
  const ink = "#e4ecf5";
  const turns = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };
  const round = (n) => Math.round(n * 100) / 100 + 0;
  const placer = (at, turn) => {
    const [c, s] = turns[turn] ?? turns[0];
    return (u, v) => [round(at[0] + u * c - v * s), round(at[1] + u * s + v * c)];
  };
  const node = (tag, attrs, kids = [], text = null) => ({ tag, attrs, kids, text });
  const strokes = (p, runs, extra = {}) => node("path", { d: runs.map((run) => run.map((q, i) => (i ? "L" : "M") + p(...q).join(" ")).join(" ")).join(" "), ...extra });
  const shut = (p, pts, extra = {}) => node("path", { d: pts.map((q, i) => (i ? "L" : "M") + p(...q).join(" ")).join(" ") + " Z", ...extra });
  const blob = (p, pts, color) => node("polygon", { points: pts.map((q) => p(...q).join(",")).join(" "), fill: color, stroke: "none" });
  const plus = (p, u, v) => strokes(p, [[[u - 6, v], [u + 6, v]], [[u, v - 6], [u, v + 6]]], { "stroke-width": 3 });
  const head = (p, from, to, color) => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const len = Math.hypot(dx, dy);
    const [ux, uy] = [dx / len, dy / len];
    return blob(p, [to, [to[0] - 10 * ux - 5 * uy, to[1] - 10 * uy + 5 * ux], [to[0] - 10 * ux + 5 * uy, to[1] - 10 * uy - 5 * ux]], color);
  };
  const text = (at, words, { size = 22, color = ink, anchor = "middle" } = {}) =>
    node("text", { x: at[0], y: at[1], fill: color, stroke: "none", "font-size": size, "font-family": "system-ui, sans-serif", "text-anchor": anchor, "dominant-baseline": "middle" }, [], String(words));
  const side = (p, center, spot, words, color) => {
    const c = p(...center);
    const at = p(...spot);
    return text(at, words, { color, anchor: at[0] > c[0] + 1 ? "start" : at[0] < c[0] - 1 ? "end" : "middle" });
  };
  const part = (kind, o, kids, pins, center, spot) => {
    const color = o.color ?? ink;
    const p = placer(o.at, o.turn ?? 0);
    const all = kids(p, color);
    if (o.label !== undefined && spot) all.push(side(p, center, spot, o.label, color));
    const at = {};
    for (const [name, q] of Object.entries(pins)) at[name] = p(...q);
    return { kind, pins: at, node: node("g", { "data-part": kind, stroke: color, fill: "none", "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round" }, all) };
  };
  const two = { a: [0, 0], b: [80, 0] };
  const resistor = (o) => part("resistor", o, (p) => [strokes(p, [[[0, 0], [24, 0]], [[56, 0], [80, 0]]]), shut(p, [[24, -10], [56, -10], [56, 10], [24, 10]])], two, [40, 0], [40, -32]);
  const led = (o) =>
    part("led", o, (p, color) => [
      node("circle", { "data-role": "light", cx: p(40, 0)[0], cy: p(40, 0)[1], r: 24, fill: color, stroke: "none", opacity: 0 }),
      strokes(p, [[[0, 0], [28, 0]], [[52, 0], [80, 0]], [[52, -14], [52, 14]], [[36, -20], [46, -30]], [[46, -16], [56, -26]]]),
      shut(p, [[28, -14], [28, 14], [52, 0]]),
      head(p, [36, -20], [50, -34], color),
      head(p, [46, -16], [60, -30], color),
    ], { a: [0, 0], k: [80, 0] }, [40, 0], [40, 36]);
  const battery = (o) =>
    part("battery", o, (p) => [strokes(p, [[[0, 0], [36, 0]], [[44, 0], [80, 0]], [[36, -22], [36, 22]]]), strokes(p, [[[44, -11], [44, 11]]], { "stroke-width": 8, "stroke-linecap": "butt" }), plus(p, 24, -20)], { p: [0, 0], n: [80, 0] }, [40, 0], [40, 38]);
  const toggle = (o) =>
    part("switch", o, (p, color) => [
      strokes(p, [[[0, 0], [24, 0]], [[56, 0], [80, 0]], [[24, 0], o.closed ? [56, 0] : [54, -20]]]),
      node("circle", { cx: p(24, 0)[0], cy: p(24, 0)[1], r: 5, fill: color }),
      node("circle", { cx: p(56, 0)[0], cy: p(56, 0)[1], r: 5, fill: color }),
    ], two, [40, 0], [40, -38]);
  const capacitor = (o) =>
    part("capacitor", o, (p) => [strokes(p, [[[0, 0], [36, 0]], [[44, 0], [80, 0]], [[36, -20], [36, 20]], [[44, -20], [44, 20]]]), ...(o.polar ? [plus(p, 24, -20)] : [])], two, [40, 0], [40, 38]);
  const transistor = (o) =>
    part("transistor", o, (p, color) => [
      node("circle", { cx: p(4, 0)[0], cy: p(4, 0)[1], r: 32 }),
      strokes(p, [[[-48, 0], [-12, 0]], [[-12, -8], [16, -26], [16, -48]], [[-12, 8], [16, 26], [16, 48]]]),
      strokes(p, [[[-12, -18], [-12, 18]]], { "stroke-width": 6 }),
      head(p, [-12, 8], [12, 23.4], color),
      text(p(-32, -18), "B", { size: 20, color }),
      text(p(34, -40), "C", { size: 20, color }),
      text(p(34, 40), "E", { size: 20, color }),
    ], { b: [-48, 0], c: [16, -48], e: [16, 48] }, [4, 0], [60, 0]);
  const ground = (o) => part("ground", { turn: 90, ...o }, (p) => [strokes(p, [[[0, 0], [18, 0]], [[18, -18], [18, 18]], [[26, -11], [26, 11]], [[34, -4], [34, 4]]])], { g: [0, 0] }, [0, 0], null);
  const route = (points, first) => {
    const out = [points[0]];
    for (const to of points.slice(1)) {
      const from = out[out.length - 1];
      if (from[0] !== to[0] && from[1] !== to[1]) out.push(first === "v" ? [from[0], to[1]] : [to[0], from[1]]);
      out.push(to);
    }
    return out.filter((q, i) => {
      if (i === 0) return true;
      const prev = out[i - 1];
      return q[0] !== prev[0] || q[1] !== prev[1];
    }).filter((q, i, all) => i === 0 || i === all.length - 1 || !((all[i - 1][0] === q[0] && q[0] === all[i + 1][0]) || (all[i - 1][1] === q[1] && q[1] === all[i + 1][1])));
  };
  const wire = (points, o = {}) => {
    const path = route(points.map((q) => [round(q[0]), round(q[1])]), o.first);
    const color = o.color ?? ink;
    return { kind: "wire", points: path, node: node("path", { d: path.map((q, i) => (i ? "L" : "M") + q.join(" ")).join(" "), fill: "none", stroke: color, "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round" }) };
  };
  const dot = (at, o = {}) => ({ kind: "dot", pins: { at }, node: node("circle", { cx: at[0], cy: at[1], r: 7, fill: o.color ?? ink }) });
  const inside = (q, a, b) => (a[0] === b[0] && q[0] === a[0] && q[1] > Math.min(a[1], b[1]) && q[1] < Math.max(a[1], b[1])) || (a[1] === b[1] && q[1] === a[1] && q[0] > Math.min(a[0], b[0]) && q[0] < Math.max(a[0], b[0]));
  const junctions = (wires, o = {}) => {
    const ends = new Map();
    for (const w of wires) for (const q of [w.points[0], w.points[w.points.length - 1]]) ends.set(q.join(","), { q, n: (ends.get(q.join(","))?.n ?? 0) + 1 });
    const found = [];
    for (const { q, n } of ends.values()) {
      const crossed = wires.some((w) => w.points.some((a, i) => i > 0 && inside(q, w.points[i - 1], a)) || w.points.slice(1, -1).some((c) => c[0] === q[0] && c[1] === q[1]));
      if (n >= 3 || crossed) found.push(dot(q, o));
    }
    return found;
  };
  const label = (at, words, o = {}) => ({ kind: "label", node: text(at, words, o) });
  const make = (doc, n) => {
    const el = doc.createElementNS(space, n.tag);
    for (const [k, v] of Object.entries(n.attrs)) el.setAttribute(k, String(v));
    if (n.text !== null) el.textContent = n.text;
    for (const kid of n.kids) el.appendChild(make(doc, kid));
    return el;
  };
  const draw = (svg, ...items) => items.flat().map((item) => svg.appendChild(make(svg.ownerDocument, item.node)));
  return { resistor, led, battery, switch: toggle, capacitor, transistor, ground, wire, junctions, dot, label, draw };
})();
