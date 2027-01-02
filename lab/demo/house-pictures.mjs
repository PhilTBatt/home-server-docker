const zigzag = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const bright = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const tint = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array(32).fill(99)];
const smallCodes = { counts: [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
const bigCodes = {
  counts: [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125],
  values: [..."01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa".matchAll(/../g)].map(([pair]) => Number.parseInt(pair, 16)),
};
const wave = Array.from({ length: 64 }, (_, at) => Math.cos((((at % 8) * 2 + 1) * Math.floor(at / 8) * Math.PI) / 16) * (at < 8 ? Math.SQRT1_2 : 1) * 0.5);

function codesOf({ counts, values }) {
  const made = [];
  let code = 0;
  let at = 0;
  counts.forEach((count, index) => {
    for (let turn = 0; turn < count; turn += 1, at += 1, code += 1) made[values[at]] = [code, index + 1];
    code *= 2;
  });
  return made;
}
const smallMade = codesOf(smallCodes);
const bigMade = codesOf(bigCodes);

export function jpegOf(width, height, pixels, quality = 84) {
  const scale = quality < 50 ? 5000 / quality : 200 - quality * 2;
  const steps = [bright, tint].map((table) => table.map((value) => Math.min(255, Math.max(1, Math.floor((value * scale + 50) / 100)))));
  const out = [0xff, 0xd8];
  const part = (mark, bytes) => out.push(0xff, mark, (bytes.length + 2) >> 8, (bytes.length + 2) & 255, ...bytes);
  part(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  steps.forEach((table, index) => part(0xdb, [index, ...zigzag.map((at) => table[at])]));
  part(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]);
  part(0xc4, [0, ...smallCodes.counts, ...smallCodes.values]);
  part(0xc4, [0x10, ...bigCodes.counts, ...bigCodes.values]);
  part(0xda, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]);
  let held = 0;
  let bits = 0;
  const put = (value, length) => {
    for (let index = length - 1; index >= 0; index -= 1) {
      held = (held << 1) | ((value >> index) & 1);
      bits += 1;
      if (bits < 8) continue;
      out.push(held);
      if (held === 255) out.push(0);
      held = 0;
      bits = 0;
    }
  };
  const last = [0, 0, 0];
  const block = new Float32Array(64);
  const half = new Float32Array(64);
  const code = (which) => {
    for (let row = 0; row < 8; row += 1) for (let to = 0; to < 8; to += 1) {
      let sum = 0;
      for (let at = 0; at < 8; at += 1) sum += block[row * 8 + at] * wave[to * 8 + at];
      half[row * 8 + to] = sum;
    }
    const table = steps[which === 0 ? 0 : 1];
    const found = zigzag.map((at) => {
      let sum = 0;
      for (let row = 0; row < 8; row += 1) sum += half[row * 8 + (at % 8)] * wave[(at >> 3) * 8 + row];
      return Math.round(sum / table[at]);
    });
    const send = (made, run, value) => {
      const size = value === 0 ? 0 : 32 - Math.clz32(Math.abs(value));
      put(...made[run * 16 + size]);
      if (size > 0) put(value > 0 ? value : value + 2 ** size - 1, size);
    };
    send(smallMade, 0, found[0] - last[which]);
    last[which] = found[0];
    let run = 0;
    const end = found.findLastIndex((value, index) => index > 0 && value !== 0);
    for (let index = 1; index <= end; index += 1) {
      if (found[index] === 0) {
        run += 1;
        continue;
      }
      for (; run > 15; run -= 16) put(...bigMade[0xf0]);
      send(bigMade, run, found[index]);
      run = 0;
    }
    if (end < 63) put(...bigMade[0]);
  };
  const shares = [[0.299, 0.587, 0.114, -128], [-0.168736, -0.331264, 0.5, 0], [0.5, -0.418688, -0.081312, 0]];
  for (let top = 0; top < height; top += 8) for (let left = 0; left < width; left += 8) for (let which = 0; which < 3; which += 1) {
    const [red, green, blue, more] = shares[which];
    for (let row = 0; row < 8; row += 1) for (let column = 0; column < 8; column += 1) {
      const at = (Math.min(height - 1, top + row) * width + Math.min(width - 1, left + column)) * 3;
      block[row * 8 + column] = pixels[at] * red + pixels[at + 1] * green + pixels[at + 2] * blue + more;
    }
    code(which);
  }
  if (bits > 0) put(127, 8 - bits);
  out.push(0xff, 0xd9);
  return Uint8Array.from(out);
}

export const hashOf = (words) => {
  let hash = 2166136261;
  for (const character of words) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return hash;
};
export function dice(words) {
  let state = hashOf(words) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

const rgb = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const mix = (from, to, share) => from.map((value, index) => value + (to[index] - value) * share);
const clamp = (value) => Math.min(1, Math.max(0, value));

export function canvas(width, height, top, low = top) {
  const pixels = new Float32Array(width * height * 3);
  const [from, to] = [rgb(top), rgb(low)];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) pixels.set(mix(from, to, y / (height - 1)), (y * width + x) * 3);
  const shape = (away, colour, strength = 1, box = [0, 0, width, height]) => {
    const paint = rgb(colour);
    for (let y = Math.max(0, Math.floor(box[1])); y < Math.min(height, Math.ceil(box[3])); y += 1) for (let x = Math.max(0, Math.floor(box[0])); x < Math.min(width, Math.ceil(box[2])); x += 1) {
      const share = clamp(0.5 - away(x + 0.5, y + 0.5)) * strength;
      if (share <= 0) continue;
      const at = (y * width + x) * 3;
      for (let index = 0; index < 3; index += 1) pixels[at + index] += (paint[index] - pixels[at + index]) * share;
    }
  };
  const made = {
    width,
    height,
    shape,
    circle: (x, y, size, colour, strength) => shape((px, py) => Math.hypot(px - x, py - y) - size, colour, strength, [x - size - 1, y - size - 1, x + size + 2, y + size + 2]),
    ring: (x, y, size, thick, colour, strength) => shape((px, py) => Math.abs(Math.hypot(px - x, py - y) - size) - thick / 2, colour, strength, [x - size - thick, y - size - thick, x + size + thick, y + size + thick]),
    box: (x, y, wide, tall, colour, strength, round = 0) => shape((px, py) => {
      const dx = Math.abs(px - x - wide / 2) - wide / 2 + round;
      const dy = Math.abs(py - y - tall / 2) - tall / 2 + round;
      return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - round;
    }, colour, strength, [x - 1, y - 1, x + wide + 1, y + tall + 1]),
    line: (x, y, tox, toy, thick, colour, strength) => shape((px, py) => {
      const along = clamp(((px - x) * (tox - x) + (py - y) * (toy - y)) / ((tox - x) ** 2 + (toy - y) ** 2 || 1));
      return Math.hypot(px - x - along * (tox - x), py - y - along * (toy - y)) - thick / 2;
    }, colour, strength, [Math.min(x, tox) - thick, Math.min(y, toy) - thick, Math.max(x, tox) + thick, Math.max(y, toy) + thick]),
    hill: (level, colour, strength) => shape((px, py) => level(px) - py, colour, strength),
    fan: (points, colour, strength) => shape((px, py) => {
      let [most, least] = [-Infinity, Infinity];
      points.forEach(([x, y], index) => {
        const [nx, ny] = points[(index + 1) % points.length];
        const away = ((px - x) * (ny - y) - (py - y) * (nx - x)) / Math.hypot(nx - x, ny - y);
        most = Math.max(most, away);
        least = Math.min(least, away);
      });
      return Math.min(most, -least);
    }, colour, strength, [Math.min(...points.map(([x]) => x)) - 1, Math.min(...points.map(([, y]) => y)) - 1, Math.max(...points.map(([x]) => x)) + 2, Math.max(...points.map(([, y]) => y)) + 2]),
    grain: (amount, seed) => {
      const roll = dice(seed);
      for (let at = 0; at < pixels.length; at += 3) {
        const more = (roll() - 0.5) * amount;
        for (let index = 0; index < 3; index += 1) pixels[at + index] += more;
      }
      return made;
    },
    jpeg: (quality) => jpegOf(width, height, pixels.map((value) => Math.min(255, Math.max(0, value))), quality),
  };
  return made;
}

const scenes = {
  dusk(art, [, low, one, two, three], roll) {
    const { width, height } = art;
    art.circle(width * (0.3 + roll() * 0.4), height * 0.42, width * 0.17, one);
    [0.58, 0.68, 0.8].forEach((level, index) => {
      const lean = roll() * 6;
      art.hill((x) => height * (level + 0.05 * Math.sin((x / width) * 5 + lean) + 0.02 * Math.sin((x / width) * 13 + lean)), [two, three, low][index]);
    });
  },
  rings(art, [, , one, two, three], roll) {
    const { width, height } = art;
    const [x, y] = [width * (0.35 + roll() * 0.3), height * (0.35 + roll() * 0.3)];
    for (let turn = 9; turn > 0; turn -= 1) art.circle(x, y, (width * 0.075) * turn, [one, two, three][turn % 3]);
  },
  tiles(art, [, , one, two, three], roll) {
    const size = art.width / 5;
    for (let y = 0; y * size < art.height; y += 1) for (let x = 0; x < 5; x += 1) {
      const pick = Math.floor(roll() * 5);
      const [left, top, colour] = [x * size, y * size, [one, two, three][Math.floor(roll() * 3)]];
      if (pick === 0) art.box(left + 2, top + 2, size - 4, size - 4, colour, 1, 6);
      if (pick === 1) art.circle(left + size / 2, top + size / 2, size * 0.42, colour);
      if (pick === 2) art.fan([[left, top + size], [left + size, top + size], [left + size, top]], colour);
      if (pick === 3) art.ring(left + size / 2, top + size / 2, size * 0.33, size * 0.14, colour);
    }
  },
  waves(art, [, , one, two, three], roll) {
    const lean = roll() * 6;
    for (let turn = 0; turn < 9; turn += 1) art.hill((x) => art.height * (0.22 + turn * 0.09) + art.height * 0.035 * Math.sin((x / art.width) * 9 + lean + turn * 0.9), [one, two, three][turn % 3], 0.9);
  },
  city(art, [, low, one, two, three], roll) {
    const { width, height } = art;
    art.circle(width * 0.72, height * 0.25, width * 0.1, one);
    for (let x = 0; x < width; x += width / 9) {
      const tall = height * (0.25 + roll() * 0.35);
      art.box(x, height - tall, width / 9 + 1, tall, roll() > 0.5 ? two : low);
      for (let y = height - tall + 12; y < height - 8; y += 17) for (let step = 0; step < 2; step += 1) if (roll() > 0.45) art.box(x + 7 + step * 13, y, 6, 8, three);
    }
  },
  bars(art, [, , one, two, three], roll) {
    const wide = art.width / 11;
    for (let turn = 1; turn < 10; turn += 1) {
      const tall = art.height * (0.15 + roll() * 0.6);
      art.box(turn * wide + 3, (art.height - tall) / 2, wide - 6, tall, [one, two, three][turn % 3], 1, (wide - 6) / 2);
    }
  },
  peaks(art, [, low, one, two, three], roll) {
    const { width, height } = art;
    art.circle(width * 0.5, height * 0.3, width * 0.13, one);
    for (let turn = 0; turn < 4; turn += 1) {
      const [x, tall, half] = [width * (0.1 + turn * 0.27), height * (0.3 + roll() * 0.25), width * (0.24 + roll() * 0.1)];
      art.fan([[x - half, height], [x, height - tall], [x + half, height]], turn % 2 ? two : three);
      art.fan([[x - half * 0.22, height - tall * 0.78], [x, height - tall], [x + half * 0.22, height - tall * 0.78]], "#f4efe6");
    }
    art.box(0, height * 0.9, width, height * 0.1, low);
  },
  stars(art, [, , one, two, three], roll) {
    for (let turn = 0; turn < 120; turn += 1) art.circle(roll() * art.width, roll() * art.height, 0.6 + roll() * 1.8, "#f7f2dd", 0.4 + roll() * 0.6);
    const [x, y, size] = [art.width * (0.35 + roll() * 0.3), art.height * 0.45, art.width * 0.2];
    art.circle(x, y, size, one);
    art.circle(x + size * 0.28, y - size * 0.2, size * 0.8, two, 0.55);
    for (let turn = 0; turn < 3; turn += 1) art.line(x - size * 1.7, y + size * (0.45 - turn * 0.06), x + size * 1.7, y - size * (0.4 + turn * 0.06), 4 - turn, three, 0.9 - turn * 0.2);
  },
  boat(art, [, low, one, two, three], roll) {
    const { width, height } = art;
    art.circle(width * (0.25 + roll() * 0.5), height * 0.3, width * 0.11, one);
    for (let turn = 0; turn < 5; turn += 1) art.hill((x) => height * (0.64 + turn * 0.075) + 5 * Math.sin((x / width) * 20 + turn * 1.7), turn % 2 ? two : low, 0.95);
    const [x, y] = [width * 0.5, height * 0.64];
    art.fan([[x - width * 0.16, y], [x - width * 0.11, y + height * 0.05], [x + width * 0.1, y + height * 0.05], [x + width * 0.16, y]], three);
    art.fan([[x, y - 4], [x, y - height * 0.24], [x + width * 0.13, y - 4]], "#f4efe6");
    art.fan([[x - 5, y - 4], [x - 5, y - height * 0.18], [x - width * 0.1, y - 4]], one);
  },
  door(art, [, low, one, two, three], roll) {
    const { width, height } = art;
    art.box(0, height * 0.82, width, height * 0.18, low);
    for (let turn = 4; turn > 0; turn -= 1) art.box(width / 2 - turn * width * 0.09, height * (0.78 - turn * 0.13), turn * width * 0.18, height * (0.04 + turn * 0.13), [one, two, three][turn % 3], 1, width * 0.06);
    art.circle(width * 0.5 + width * 0.05, height * 0.72, 3, "#f4efe6");
    for (let turn = 0; turn < 20; turn += 1) art.circle(roll() * width, roll() * height * 0.3, 1.2, "#f4efe6", 0.7);
  },
};
export const sceneNames = Object.keys(scenes);

const paints = [
  ["#1b1f3b", "#45315d", "#ff8f5c", "#a13d63", "#f6c667"],
  ["#0f2d33", "#1d5c5a", "#f2b84b", "#2f8f83", "#e3e0c5"],
  ["#2a1636", "#5b2246", "#ff5f6d", "#8f3a84", "#ffc371"],
  ["#f0e4d0", "#d9a566", "#c8553d", "#588b8b", "#2f4858"],
  ["#10243f", "#1f4e79", "#7fd1e8", "#345f9c", "#f4e285"],
  ["#22302a", "#3c5a3f", "#d8e26b", "#6f9b5a", "#f0efe0"],
  ["#3a2618", "#7a4a26", "#f0a35c", "#b3552e", "#f7ddb0"],
  ["#e9eef2", "#b7cad6", "#e4572e", "#29538f", "#f3a712"],
  ["#14141f", "#2c2c46", "#9d7cff", "#3f7cff", "#42e2b8"],
  ["#3b0f1b", "#7a1f35", "#ffb3a7", "#c8324d", "#ffe3c2"],
];
const kept = new Map();

export function pictureFor(name, { width = 300, height = width, scene, paint, quality } = {}) {
  const key = `${name}|${width}|${height}`;
  if (!kept.has(key)) {
    const roll = dice(name);
    roll();
    const colours = paints[paint ?? Math.floor(roll() * paints.length)];
    const art = canvas(width, height, colours[0], colours[1]);
    scenes[scene ?? sceneNames[Math.floor(roll() * sceneNames.length)]](art, colours, roll);
    kept.set(key, art.grain(9, name).jpeg(quality));
    if (kept.size > 120) kept.delete(kept.keys().next().value);
  }
  return kept.get(key);
}
