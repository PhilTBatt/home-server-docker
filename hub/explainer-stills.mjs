import { deflateSync } from "node:zlib";

const figures = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111"];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function coilPath(coil, from, to) {
  const along = sub(to, from);
  const long = Math.hypot(...along) || 1;
  const w = along.map((one) => one / long);
  const side = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const raw = [w[1] * side[2] - w[2] * side[1], w[2] * side[0] - w[0] * side[2], w[0] * side[1] - w[1] * side[0]];
  const size = Math.hypot(...raw);
  const u = raw.map((one) => one / size);
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const count = Math.ceil(coil.turns * 16);
  return Array.from({ length: count + 1 }, (_, k) => {
    const turn = (k / 16) * Math.PI * 2;
    return [0, 1, 2].map((axis) => from[axis] + along[axis] * (k / count) + (u[axis] * Math.cos(turn) + v[axis] * Math.sin(turn)) * coil.r);
  });
}

export function draw({ film, loaded, basisOf, tan }, t, width, height) {
  const aspect = width / height;
  const state = film.at(t, { aspect });
  const basis = basisOf(state.pose);
  const { slice } = state;
  const parts = state.parts.filter((one) => one.seen > 0.5 && loaded.shapes.has(one.shape));
  const depth = new Float32Array(width * height).fill(Infinity);
  const which = new Int16Array(width * height).fill(-1);
  const light = new Float32Array(width * height);
  const capped = new Uint8Array(width * height);
  const glass = new Map();
  const spot = (point) => {
    const to = sub(point, basis.eye);
    const deep = dot(to, basis.forward);
    const safe = Math.max(deep, 1e-6);
    return [((dot(to, basis.right) / (safe * tan * aspect) + 1) / 2) * width, ((1 - dot(to, basis.up) / (safe * tan)) / 2) * height, deep];
  };
  parts.forEach((part, index) => {
    const { positions, indices } = loaded.shapes.get(part.shape);
    const m = part.pose;
    const cut = slice !== null && !slice.whole.has(part.id) ? slice : null;
    const clear = part.glass > 0.4;
    if (clear) glass.set(index, new Float32Array(width * height).fill(Infinity));
    const into = clear ? glass.get(index) : depth;
    const count = positions.length / 3;
    const world = new Float64Array(count * 3);
    const flat = new Float64Array(count * 3);
    for (let k = 0; k < count; k += 1) {
      const [x, y, z] = [positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]];
      const at = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
      world.set(at, k * 3);
      flat.set(spot(at), k * 3);
    }
    for (let k = 0; k < indices.length; k += 3) {
      const [a, b, c] = [indices[k] * 3, indices[k + 1] * 3, indices[k + 2] * 3];
      if (flat[a + 2] < 1e-3 || flat[b + 2] < 1e-3 || flat[c + 2] < 1e-3) continue;
      const [ax, ay, bx, by, cx, cy] = [flat[a], flat[a + 1], flat[b], flat[b + 1], flat[c], flat[c + 1]];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      const [left, right] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))];
      const [top, bottom] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5))];
      if (left > right || top > bottom) continue;
      const e1 = [world[b] - world[a], world[b + 1] - world[a + 1], world[b + 2] - world[a + 2]];
      const e2 = [world[c] - world[a], world[c + 1] - world[a + 1], world[c + 2] - world[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const size = Math.hypot(...n) || 1;
      const away = dot(n, sub([world[a], world[a + 1], world[a + 2]], basis.eye)) > 0;
      const shine = 0.3 + 0.5 * Math.abs(dot(n, basis.forward)) / size + 0.2 * Math.max(0, n[2] / size);
      const [za, zb, zc] = [flat[a + 2], flat[b + 2], flat[c + 2]];
      const [sa, sb, sc] = cut === null ? [0, 0, 0] : [world[a + cut.axis], world[b + cut.axis], world[c + cut.axis]];
      for (let y = top; y <= bottom; y += 1) {
        const py = y + 0.5;
        for (let x = left; x <= right; x += 1) {
          const px = x + 0.5;
          const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
          if (wa < 0) continue;
          const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
          if (wb < 0) continue;
          const wc = 1 - wa - wb;
          if (wc < 0) continue;
          const over = wa / za + wb / zb + wc / zc;
          const deep = 1 / over;
          const here = y * width + x;
          if (deep >= into[here]) continue;
          if (cut !== null) {
            const place = (wa * sa / za + wb * sb / zb + wc * sc / zc) * deep;
            if ((place - cut.at) * cut.keep < 0) continue;
          }
          into[here] = deep;
          if (clear) continue;
          which[here] = index;
          light[here] = shine;
          capped[here] = cut !== null && away ? 1 : 0;
        }
      }
    }
  });
  const coils = state.coils.filter((one) => one.seen > 0.5).map((one) => ({ ...one, path: coilPath(loaded.coils.find((coil) => coil.id === one.id), one.from, one.to) }));
  return { state, width, height, parts, coils, depth, which, light, capped, glass, spot };
}

export function sees(shot, id, near = null) {
  const { width, height, parts, coils, depth, which, glass, spot } = shot;
  const reach = 3;
  const close = (x, y) => near === null || (Math.abs(x + 0.5 - near[0]) <= reach && Math.abs(y + 0.5 - near[1]) <= reach);
  const [x0, x1] = near === null ? [0, width - 1] : [Math.max(0, Math.floor(near[0] - reach)), Math.min(width - 1, Math.ceil(near[0] + reach))];
  const [y0, y1] = near === null ? [0, height - 1] : [Math.max(0, Math.floor(near[1] - reach)), Math.min(height - 1, Math.ceil(near[1] + reach))];
  let count = 0;
  parts.forEach((part, index) => {
    if (part.id !== id) return;
    const clear = glass.get(index);
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const here = y * width + x;
      if (close(x, y) && (clear === undefined ? which[here] === index : clear[here] < depth[here])) count += 1;
    }
  });
  for (const coil of coils) {
    if (coil.id !== id) continue;
    for (const point of coil.path) {
      const [x, y, deep] = spot(point);
      const here = Math.floor(y) * width + Math.floor(x);
      if (x >= 0 && y >= 0 && x < width && y < height && deep <= depth[here] * 1.0005 && (near === null || Math.hypot(x - near[0], y - near[1]) < width * 0.04)) count += 1;
    }
  }
  return count;
}

export function front(shot, near) {
  const [x, y] = near.map(Math.floor);
  if (x < 0 || y < 0 || x >= shot.width || y >= shot.height) return null;
  const index = shot.which[y * shot.width + x];
  return index < 0 ? null : shot.parts[index].id;
}

export function togetherIn({ joints }, boxOf) {
  const moves = new Set(joints.filter((one) => one.kind !== "fixed").map((one) => one.part));
  const root = (id) => {
    const held = joints.find((one) => one.part === id && one.kind === "fixed" && one.on !== null);
    return held === undefined || moves.has(id) ? id : root(held.on);
  };
  const touch = (a, b) => a !== null && b !== null && [0, 1, 2].every((axis) => a.min[axis] <= b.max[axis] + 0.01 && b.min[axis] <= a.max[axis] + 0.01);
  return (one, other) => root(one) === root(other) || (!moves.has(root(one)) && !moves.has(root(other)) && touch(boxOf(one), boxOf(other)));
}

export function hiddenIn(scene, design, nameOf) {
  const [width, height] = [640, 315];
  return scene.film.beats.flatMap((beat) => {
    const { moment } = beat;
    const labels = moment.labels ?? [];
    const lit = moment.light ?? [];
    if (labels.length === 0 && lit.length === 0) return [];
    const last = beat.seconds - 0.1;
    const times = [beat.settled, (beat.settled + last) / 2, Math.max(beat.settled, beat.still), last].map((one) => beat.from + Math.min(one, last));
    const shots = times.map((time) => draw(scene, time, width, height));
    const things = new Set([...shots[0].state.parts, ...shots[0].state.coils].map((one) => one.id));
    const out = [];
    labels.forEach((label, which) => {
      if (!things.has(label.on)) return;
      const there = shots.map((shot) => shot.spot(shot.state.tags[which].point));
      if (shots.some((shot, k) => sees(shot, label.on, there[k]) > 0)) return;
      const other = front(shots[2], there[2]);
      if (other !== null && other !== label.on && togetherIn(design, (id) => scene.film.boxAt(shots[2].state, id))(other, label.on)) return;
      out.push({ moment: moment.id, words: other === null || other === label.on ? `The label '${label.text}' points past ${nameOf(label.on)}, at nothing.` : `The label '${label.text}' lands on ${nameOf(other)}, not ${nameOf(label.on)}: something's in front of it, or its 'at' is off it.` });
    });
    for (const id of lit) if (things.has(id) && shots.every((shot) => sees(shot, id) < 6)) out.push({ moment: moment.id, words: `${nameOf(id)} is lit, and it can't be seen from there.` });
    return out;
  });
}

function crc(bytes) {
  let sum = ~0;
  for (const one of bytes) {
    sum ^= one;
    for (let k = 0; k < 8; k += 1) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1;
  }
  return ~sum >>> 0;
}

export function png(rgb, width, height) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) rows.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

export function paint(scene, shot, numbers = true) {
  const { width, height, parts, coils, state, which, light, capped, glass, depth, spot } = shot;
  const rgb = new Uint8Array(width * height * 3);
  const technical = state.look.to === 1;
  const muted = [...state.parts, ...state.coils].some((one) => one.lit > 0.5);
  const shade = (value) => Math.round(255 * Math.min(1, Math.max(0, value)) ** (1 / 2.2));
  const colourOf = (one) => {
    const ink = scene.loaded.paints[one.shape ?? one.id] ?? scene.loaded.paints[one.id];
    const own = technical ? ink.calm : ink.colour;
    return muted && one.lit < 0.5 ? own.map((value) => value * 0.12 + 0.09) : own;
  };
  const put = (x, y, colour, much = 1) => {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const at = (py * width + px) * 3;
    for (let k = 0; k < 3; k += 1) rgb[at + k] = Math.round(rgb[at + k] * (1 - much) + colour[k] * much);
  };
  const line = (points, colour, wide, hidden) => {
    for (let k = 1; k < points.length; k += 1) {
      const [a, b] = [points[k - 1], points[k]];
      const steps = Math.min(4000, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5) + 1);
      for (let s = 0; s <= steps; s += 1) {
        const [x, y, deep] = [0, 1, 2].map((axis) => a[axis] + (b[axis] - a[axis]) * (s / steps));
        if (hidden && !(deep <= (depth[Math.floor(y) * width + Math.floor(x)] ?? Infinity) * 1.0005)) continue;
        for (let dy = 0; dy < wide; dy += 1) for (let dx = 0; dx < wide; dx += 1) put(x + dx - wide / 2, y + dy - wide / 2, colour);
      }
    }
  };
  const inks = parts.map(colourOf);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const here = y * width + x;
    const index = which[here];
    const base = index < 0 ? [0.012, 0.02, 0.04] : inks[index].map((value) => value * (capped[here] === 1 ? ((x + y) % 9 === 0 ? 1.25 : 0.95) : light[here]));
    put(x, y, base.map(shade));
  }
  for (const [index, deep] of glass) for (let here = 0; here < deep.length; here += 1) if (deep[here] < depth[here]) put(here % width, Math.floor(here / width), inks[index].map((value) => shade(value * 1.3)), 0.22);
  for (const coil of coils) line(coil.path.map(spot), colourOf(coil).map((value) => shade(value * 1.2)), 2, true);
  const tones = { plain: [120, 215, 235], good: [90, 220, 130], bad: [240, 90, 80] };
  for (const one of state.drawings) if (one.shown > 0.3) line(one.points.map(spot), tones[one.tone] ?? tones.plain, 2, false);
  for (const one of state.pointers) if (one.shown > 0.3) line(one.path.map(spot), one.tone === "plain" || tones[one.tone] === undefined ? [250, 205, 90] : tones[one.tone], 3, false);
  if (numbers) state.tags.forEach((tag, k) => {
    const [x, y] = spot(tag.point);
    for (let dy = -9; dy <= 9; dy += 1) for (let dx = -9; dx <= 9; dx += 1) if (Math.hypot(dx, dy) <= 9) put(x + dx, y + dy, Math.hypot(dx, dy) > 7.5 ? [255, 255, 255] : [12, 16, 26]);
    [...figures[(k + 1) % 10]].forEach((one, at) => {
      if (one === "1") for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(x - 3 + (at % 3) * 2 + dx, y - 5 + Math.floor(at / 3) * 2 + dy, [255, 255, 255]);
    });
  });
  return rgb;
}

export function sheets(scene, each = 6, width = 640, height = 315) {
  const { beats } = scene.film;
  return Array.from({ length: Math.ceil(beats.length / each) }, (_, page) => {
    const some = beats.slice(page * each, (page + 1) * each);
    const [across, down] = [2, Math.ceil(some.length / 2)];
    const [wide, tall] = [across * width + 6, down * height + (down - 1) * 6];
    const rgb = new Uint8Array(wide * tall * 3).fill(235);
    some.forEach((beat, k) => {
      const one = paint(scene, draw(scene, beat.from + beat.still, width, height));
      const [left, top] = [(k % 2) * (width + 6), Math.floor(k / 2) * (height + 6)];
      for (let y = 0; y < height; y += 1) rgb.set(one.subarray(y * width * 3, (y + 1) * width * 3), ((top + y) * wide + left) * 3);
    });
    return { bytes: png(rgb, wide, tall), moments: some.map((beat) => ({ id: beat.moment.id, labels: (beat.moment.labels ?? []).map((label, at) => `${at + 1} ${label.text}`) })) };
  });
}

export function large(scene, id, share, width = 1280, height = 630) {
  const beat = scene.film.beats.find((one) => one.moment.id === id);
  if (beat === undefined || !(share >= 0 && share <= 1)) return null;
  return png(paint(scene, draw(scene, beat.from + Math.min(beat.seconds - 0.05, beat.seconds * share), width, height), false), width, height);
}
