(function (root) {
  const Tiny = root.Tiny;
  const SS = 24, AQ = 11, LQ = 10;
  const P2 = [];
  for (let i = 0; i < 64; i++) P2.push(Math.pow(2, i));

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function rsh(v, s) {
    if (s > 0) return Math.floor((v + P2[s - 1]) / P2[s]);
    return v * P2[-s];
  }
  function bitlen(v) {
    if (v < 4294967296) return 32 - Math.clz32(v);
    return 32 + bitlen(Math.floor(v / 4294967296));
  }
  function isqrt(v) {
    let r = Math.floor(Math.sqrt(v));
    while (r * r > v) r--;
    while ((r + 1) * (r + 1) <= v) r++;
    return r;
  }
  function rmsnorm(x, d) {
    const out = new Array(d);
    let mx = 0;
    for (let i = 0; i < d; i++) { const v = Math.abs(x[i]); if (v > mx) mx = v; }
    if (mx === 0) { for (let i = 0; i < d; i++) out[i] = 0; return out; }
    const sh = bitlen(mx) - 12;
    const xs = new Array(d);
    let ss = 0;
    for (let i = 0; i < d; i++) { xs[i] = rsh(x[i], sh); ss += xs[i] * xs[i]; }
    let R = isqrt(Math.floor(ss * 256 / d));
    if (R < 1) R = 1;
    for (let i = 0; i < d; i++) {
      const ax = Math.abs(xs[i]);
      let v = Math.floor((ax * 32768 + (R >> 1)) / R);
      if (v > 16383) v = 16383;
      out[i] = xs[i] < 0 ? -v : v;
    }
    return out;
  }

  function parseBundle(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8.length < 12 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== "TNYS") throw new Error("The file isn't a tiny models bundle.");
    const version = dv.getUint32(4, true), count = dv.getUint32(8, true);
    if (version !== 1) throw new Error("This bundle is version " + version + "; the page reads version 1.");
    let o = 12;
    const models = [], json = {};
    for (let i = 0; i < count; i++) {
      const kind = u8[o], ll = u8[o + 1];
      let label = "";
      for (let j = 0; j < ll; j++) label += String.fromCharCode(u8[o + 2 + j]);
      o += 2 + ll;
      const len = dv.getUint32(o, true);
      o += 4;
      o = (o + 3) & ~3;
      if (o + len > u8.length) throw new Error("The bundle is cut short.");
      const data = u8.subarray(o, o + len);
      o += len;
      o = (o + 3) & ~3;
      if (kind === 1) {
        const M = Tiny.load(data);
        M.label = label;
        models.push(M);
      } else if (kind === 2) {
        json[label] = JSON.parse(new TextDecoder().decode(data));
      }
    }
    if (!models.length) throw new Error("The bundle has no models in it.");
    return { models, json };
  }

  const FIX = { "\u201c": '"', "\u201d": '"', "\u2018": "'", "\u2019": "'", "\u2014": " - ", "\u2013": "-", "\u2026": "...", "\u00a0": " ", "\t": " ", "\r": "" };
  function Tokenizer(j, fallbackPieces) {
    this.pieces = (j && j.pieces) || fallbackPieces;
    this.merges = (j && j.merges) || [];
    this.base = this.pieces.length - this.merges.length;
    this.rank = new Map();
    for (let i = 0; i < this.merges.length; i++) this.rank.set(this.merges[i][0] * 65536 + this.merges[i][1], i);
    this.index = new Map();
    for (let i = 0; i < this.pieces.length; i++) if (!this.index.has(this.pieces[i])) this.index.set(this.pieces[i], i);
  }
  Tokenizer.prototype.normalise = function (text) {
    let t = "";
    for (const ch of text) {
      const f = FIX[ch];
      if (f !== undefined) { t += f; continue; }
      const c = ch.codePointAt(0);
      t += (c >= 32 && c < 127) || ch === "\n" ? ch : " ";
    }
    t = t.replace(/ +/g, " ").replace(/ *\n */g, "\n");
    return t.trim();
  };
  Tokenizer.prototype.chunks = function (text) {
    return text.match(/ ?[A-Za-z]+| ?[0-9]| ?[^A-Za-z0-9\s]|\n/g) || [];
  };
  Tokenizer.prototype.encodeChunk = function (w) {
    const q = this.index.get("?");
    let s = [];
    for (const c of w) s.push(this.index.has(c) ? this.index.get(c) : q);
    while (s.length > 1) {
      let best = -1, bi = -1;
      for (let i = 0; i < s.length - 1; i++) {
        const r = this.rank.get(s[i] * 65536 + s[i + 1]);
        if (r !== undefined && (best < 0 || r < best)) { best = r; bi = i; }
      }
      if (best < 0) break;
      s = s.slice(0, bi).concat([this.base + best], s.slice(bi + 2));
    }
    return s;
  };
  Tokenizer.prototype.encode = function (text) {
    const out = [];
    for (const w of this.chunks(this.normalise(text))) for (const t of this.encodeChunk(w)) out.push(t);
    return out;
  };

  function weightCount(M) {
    return M.vocab * M.dim + M.layers * (2 * M.dim * M.dim + 2 * M.kvd * M.dim + 3 * M.hidden * M.dim);
  }

  function lensLogits(M, resid) {
    const D = M.dim;
    const a = rmsnorm(resid, D);
    const a2 = new Array(D);
    for (let i = 0; i < D; i++) a2[i] = clamp(rsh(a[i] * M.gf[i], 12), -65535, 65535);
    const eq = M.emb.q;
    const logits = new Int32Array(M.vocab);
    for (let t = 0; t < M.vocab; t++) {
      let s = 0;
      const b = t * D;
      for (let i = 0; i < D; i++) s += eq[b + i] * a2[i];
      logits[t] = clamp(rsh(s * M.emb.m[t], SS + AQ - LQ), -4194304, 4194304);
    }
    return logits;
  }

  function distAt(M, logits, wild) {
    const temp = Tiny.TEMPS[clamp(wild, 0, Tiny.TEMPS.length - 1)];
    return Tiny.Run.prototype.dist.call({ M, temp }, logits);
  }

  function topOf(M, d, n, allowedOnly) {
    const order = [];
    for (let t = 0; t < M.vocab; t++) if (!allowedOnly || d.e[t] > 0) order.push(t);
    order.sort((p, q) => d.raw[q] - d.raw[p] || p - q);
    return order.slice(0, n).map(t => ({ tok: t, p: d.raw[t] / d.rawTot, allowed: d.e[t] > 0 }));
  }

  function lensTop(M, resid, wild, n) {
    return topOf(M, distAt(M, lensLogits(M, resid), wild), n || 3, false);
  }

  function makeRun(M, story, who, wild, opts) {
    opts = opts || {};
    const r = new Tiny.Run(M, story, who, wild, opts);
    if (opts.capture) {
      r.step = function (tok) {
        const l = Tiny.Run.prototype.step.call(this, tok);
        this._logits = l;
        return l;
      };
    }
    return r;
  }

  function nextOf(r) {
    const out = r.next();
    if (out && r.capture) {
      out.logits = r._logits;
      if (out.sampled) out.rng = r.rng;
    }
    return out;
  }

  function embedRow(M, tok) {
    const D = M.dim, out = new Array(D), m = M.emb.m[tok];
    for (let i = 0; i < D; i++) out[i] = M.emb.q[tok * D + i] * m;
    return out;
  }

  function neighbours(M, tok, n, skip) {
    const D = M.dim, q = M.emb.q;
    const norms = M._norms || (M._norms = (() => {
      const a = new Float64Array(M.vocab);
      for (let t = 0; t < M.vocab; t++) { let s = 0; for (let i = 0; i < D; i++) s += q[t * D + i] * q[t * D + i]; a[t] = Math.sqrt(s) || 1; }
      return a;
    })());
    const res = [];
    for (let t = 0; t < M.vocab; t++) {
      if (t === tok || (skip && skip(t))) continue;
      let s = 0;
      for (let i = 0; i < D; i++) s += q[tok * D + i] * q[t * D + i];
      res.push({ tok: t, sim: s / (norms[tok] * norms[t]) });
    }
    res.sort((a, b) => b.sim - a.sim);
    return res.slice(0, n);
  }

  const Sched = (function () {
    const ch = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
    const queue = [];
    let pending = false;
    function kick() {
      if (pending) return;
      pending = true;
      if (ch) ch.port2.postMessage(0); else setTimeout(pump, 0);
    }
    function pump() {
      pending = false;
      const t0 = performance.now();
      while (queue.length && performance.now() - t0 < 9) {
        const job = queue[0];
        if (job.cancelled) { queue.shift(); continue; }
        let r;
        try { r = job.it.next(); } catch (e) { queue.shift(); if (job.onError) job.onError(e); else console.error(e); continue; }
        if (r.done) { queue.shift(); if (job.onDone) job.onDone(r.value); }
        else if (job.onYield) job.onYield(r.value);
      }
      if (queue.length) kick();
    }
    if (ch) ch.port1.onmessage = pump;
    return {
      run(it, handlers) {
        const job = Object.assign({ it, cancelled: false }, handlers || {});
        queue.push(job);
        kick();
        return { cancel() { job.cancelled = true; } };
      },
    };
  })();

  root.TinyX = { parseBundle, Tokenizer, weightCount, lensLogits, lensTop, distAt, topOf, makeRun, nextOf, embedRow, neighbours, rmsnorm, Sched };
})(this);

(function (root) {
  const E = (cx, cy, rx, ry, rot) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ""}/>`;
  const F = d => `<path d="${d}"/>`;
  const L = (d, w) => `<path d="${d}" fill="none" stroke-width="${w}"/>`;
  const C = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;

  const DRAW = {
    trex: () => [
      F("M46,27 C32,25 16,28 3,35 C16,34 32,37 48,39 Z"),
      E(58, 32, 16, 10.5, -6),
      F("M66,26 C70,22 74,20 79,20 L80,31 C76,33 71,34 67,35 Z"),
      F("M72,19 C75,13 84,11 92,12 C98,12.5 103,14.5 105,18 C105.5,20.5 103.5,21.8 100,22 L82,23.4 C77,23.6 73,22.5 72,19 Z"), F("M76,22 L101,24 C101,26.5 98,28.5 93,29 C87,29.6 81,29.4 77,28 C75,26.5 75,24 76,22 Z"),
      L("M76,33 Q79,35 81,37.5", 2.2),
      E(63, 38, 6, 7, 10), L("M63,42 L62,50", 4), L("M62,50 L62.5,55 L68,55", 2.6),
      E(56, 39, 8, 8.5, 10), L("M56,44 L54,52", 5), L("M54,52 L55,57 L62,57", 3.1),

    ],
    allosaurus: () => [
      F("M44,28 C30,26 14,29 2,35 C14,34 30,36 46,38 Z"),
      E(57, 32, 15, 9, -4),
      F("M65,27 C70,23 74,21 79,21 L80,30 C76,32 71,33 67,34 Z"),
      F("M76,19 C80,15 89,14 98,15.5 C103,16.5 107,18.5 107,20.5 C106,21.6 103,22 99,22.2 L80,23 C77.5,22.6 75.8,21 76,19 Z"), F("M78,22.4 L104,23.6 C103,25.6 99,26.8 93,27.2 C87,27.6 82,27.3 79,26.2 C77.5,25 77.5,23.4 78,22.4 Z"),
      F("M83,16 L86,11.5 L88.5,15.6 Z"),
      L("M73,32 Q77,35.5 79,39", 2.4), L("M79,39 L82,40", 1.4),
      E(62, 37, 5.5, 6.5, 10), L("M62,41 L61,50", 3.6), L("M61,50 L61.5,55 L67,55", 2.4),
      E(55, 38, 7.5, 8, 10), L("M55,43 L53,52", 4.6), L("M53,52 L54,57 L61,57", 2.9),

    ],
    velociraptor: () => [
      F("M48,33 C34,31 18,31 4,30 C18,33 34,37 50,39 Z"),
      E(58, 35, 11, 6.5, -8),
      L("M66,31 Q71,25 75,23.5", 3.6),
      F("M73,21.5 C77,19.5 84,19.5 92,21.5 C93.5,22.5 92.5,24 90,24.5 C84,25.5 78,25.5 74,24.5 C72.5,23.8 72.5,22.4 73,21.5 Z"),
      F("M61,33 C67,32 73,35 77,39 C72,41 66,41 61,37 Z"),
      E(61, 39, 4, 5, 10), L("M61,42 L60,50", 2.6), L("M60,50 L60.5,55 L65,55", 1.8),
      E(55, 39.5, 5.5, 6.5, 10), L("M55,43 L53.5,51", 3.2), L("M53.5,51 L54,56.5 L60,56.5", 2.1), L("M58,56 Q58.5,52.5 60.5,51.5", 1.5),

    ],
    oviraptor: () => [
      F("M46,31 C36,29 26,28 14,24 C22,30 34,36 48,38 Z"),
      E(57, 33, 12, 8, -10),
      L("M66,28 Q70.5,21 73.5,17.5", 4),
      C(77, 15.5, 4.8),
      F("M80,12.5 C84,13.5 87.5,16 87.5,19 C85.5,20.5 82,20.5 79,19.5 Z"),
      F("M73.5,12.5 C73.5,7.5 78.5,5.5 81.5,7.5 C82,9.5 81,11.5 79.5,12.5 Z"),
      F("M61,32 C67,31 73,34 77,38 C72,40 66,40 61,37 Z"),
      E(61, 38.5, 4.2, 5.5, 10), L("M61,42 L60,50.5", 2.8), L("M60,50.5 L60.5,55 L65.5,55", 1.9),
      E(55, 39, 5.6, 7, 10), L("M55,44 L53.5,52", 3.4), L("M53.5,52 L54,57 L60.5,57", 2.2),

    ],
    pachy: () => [
      F("M46,34 C34,33 20,35 6,40 C20,39 34,40 48,41 Z"),
      E(57, 33, 12, 10, -24),
      L("M64,27 Q69,21 72,19", 5.2),
      C(76, 17, 6.2),
      F("M72,19 C76,19 83,20 86,22 C84,25 79,26 74,24 Z"),
      L("M67,32 Q70,35 72,37", 2),
      E(60, 40, 5, 6, 10), L("M60,44 L59,51", 3.4), L("M59,51 L59.5,55.5 L65,55.5", 2.2),
      E(54, 41, 6.5, 7, 10), L("M54,46 L52.5,52.5", 4.2), L("M52.5,52.5 L53,57 L59.5,57", 2.6),

    ],
    edmontosaurus: () => [
      F("M40,31 C28,30 14,33 2,39 C14,38 28,39 42,41 Z"),
      E(55, 34, 18, 11, -4),
      F("M68,28 C73,23 78,19 83,17 L86,23 C80,25 75,29 72,34 Z"),
      F("M81,15 C85,12 91,13 95,15 C100,16 105,18 106,21 C104,23 98,23 93,22 C89,22 85,22 82,21 Z"),
      E(58, 41, 6, 7, 10), L("M58,45 L57,51.5", 3.8), L("M57,51.5 L57.5,56 L63,56", 2.4),
      E(51, 40, 9, 9, 10), L("M51,46 L49.5,52.5", 5), L("M49.5,52.5 L50,57 L57,57", 3),
      L("M69,38 L71,49 L70,56.5", 2.8), L("M68,57 L74,57", 2),

    ],
    triceratops: () => [
      F("M36,33 C28,33 20,36 12,41 C22,40 30,41 38,41 Z"),
      E(56, 35, 21, 13, -2),
      F("M73,21 C79,14 88,14 92,20 C93,26 90,34 84,38 C78,38 74,34 72,30 Z"),
      F("M82,28 C88,26 96,28 101,32 C103,35 101,38 97,39 C92,40 86,39 82,37 Z"),
      F("M88,22 C92,16 98,13 106,12 C100,15 96,19 92,24 Z"),
      F("M97,30 C99,27 101,26 103,25 C102,28 101,30 100,32 Z"),
      L("M44,44 L44,57", 6.4), L("M52,46 L53,57", 5.6),
      L("M66,45 L67,57", 6), L("M73,43 L75,57", 5.2),
    ],
    protoceratops: () => [
      F("M38,35 C30,35 22,38 14,42 C24,41 32,42 40,42 Z"),
      E(55, 37, 17, 10.5, -4),
      E(73, 27, 5.5, 9.5, -38),
      F("M74,30 C80,27 88,29 93,33 C94.5,36 92,38.5 88,39 C84,39.5 79,38.5 76,36.5 Z"),
      F("M90,33 C93,33 95,35 95,38 C93,38 91,37 90,36 Z"),
      L("M45,44 L45,55", 5.4), L("M51,45 L52,55", 4.8),
      L("M63,45 L64,55", 5.2), L("M69,43 L71,55", 4.6),

    ],
    ankylosaurus: () => [
      F("M34,40 C24,40 16,40 9,39 C16,42 24,43 36,44 Z"),
      F("M2,38.5 C5,35 11,35.5 12.5,39 C12,42.5 6,43.5 2.5,41.5 Z"),
      F("M30,44 C32,32 44,28 57,28 C71,28 81,34 84,44 Z"),
      C(39, 33.5, 2.3), C(47, 30.5, 2.3), C(56, 29.5, 2.3), C(65, 30.5, 2.3), C(73, 33.5, 2.3),
      L("M32,40 L28,38", 2.2), L("M82,40 L86,38", 2.2),
      F("M80,37 C85,35 91,36 94,39 C95,42 92,44 88,44 C84,44 81,43 80,41 Z"),
      L("M42,44 L42,53", 6.4), L("M49,45 L50,53", 5.6),
      L("M66,45 L67,53", 6), L("M74,44 L76,53", 5.4),

    ],
    stegosaurus: () => [
      F("M34,35 C24,34 14,33 4,30 C14,35 24,39 36,41 Z"),
      L("M7,31 L3,24", 2), L("M10,32 L7,25", 2), L("M8,32 L3,36", 1.8), L("M11,33 L7,38", 1.8),
      F("M30,42 C32,28 44,22 56,22 C68,22 78,30 82,40 C70,43 46,44 30,42 Z"),
      F("M38,30 L37,20 L44,25 Z"), F("M45,25 L46,13 L52,21 Z"), F("M53,22 L56,11 L61,21 Z"),
      F("M62,23 L66,13 L69,24 Z"), F("M70,27 L74,19 L76,29 Z"),
      F("M80,36 C84,36 90,38 92,41 C91,43 87,44 83,43 C81,42 80,40 80,38 Z"),
      L("M40,42 L40,56", 5.6), L("M47,43 L48,56", 5),
      L("M66,41 L66,56", 4.4), L("M73,39 L74,56", 4),
    ],
    brachiosaurus: () => [
      F("M36,40 C28,40 20,42 12,46 C22,45 30,46 38,46 Z"),
      F("M34,44 C34,34 46,28 58,28 C66,28 72,30 74,34 C74,40 70,46 62,47 C52,48 40,48 34,44 Z"),
      F("M62,30 C66,22 70,13 76,6 L82,8 C78,16 74,26 72,36 Z"),
      F("M74,4 C77,1 83,1 86,3 C90,4 93,6 92,8 C89,9 85,9 82,9 C78,9 75,8 74,6 Z"),
      L("M42,46 L42,58", 5.4), L("M48,47 L49,58", 4.8),
      L("M62,44 L63,58", 5.6), L("M68,42 L70,58", 5),
    ],
    diplodocus: () => [
      F("M34,34 C24,33 14,34 2,38 C14,37 24,38 36,40 Z"),
      E(48, 36, 15, 9.5, -2),
      F("M58,31 C68,28 80,26 92,24 L93,28 C82,30 70,34 60,40 Z"),
      F("M91,21.5 C94,20 99,20.5 102,22 C104,23 104,25 102,26 C98,27 94,27 91,26 Z"),
      L("M40,42 L40,56", 5), L("M46,43 L47,56", 4.6),
      L("M54,43 L55,56", 4.8), L("M59,41 L61,56", 4.4),
    ],
    print: () => [
      E(60, 44, 7.5, 6.5, 0),
      F("M56,41 C54,31 56,19 60,9 C64,19 66,31 64,41 Z"),
      F("M54,43 C48,38 42,31 39,22 C45,26 52,32 58,38 Z"),
      F("M66,43 C72,38 78,31 81,22 C75,26 68,32 62,38 Z"),

    ],
  };

  const KEYS = [
    ["rex", "trex"], ["allosaur", "allosaurus"], ["velociraptor", "velociraptor"], ["oviraptor", "oviraptor"],
    ["pachy", "pachy"], ["edmonto", "edmontosaurus"], ["protocer", "protoceratops"], ["tricer", "triceratops"],
    ["ankylo", "ankylosaurus"], ["stego", "stegosaurus"], ["brachio", "brachiosaurus"], ["diplodoc", "diplodocus"],
  ];
  function kindOf(name) {
    const n = (name || "").toLowerCase();
    for (const [k, v] of KEYS) if (n.indexOf(k) >= 0) return v;
    return "print";
  }
  function svg(name, cls) {
    const k = kindOf(name);
    return `<svg class="${cls || "dino"}" viewBox="0 0 110 62" aria-hidden="true" fill="currentColor" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="0">${DRAW[k]().join("")}</svg>`;
  }
  root.Dinos = { svg, kindOf, kinds: Object.keys(DRAW) };
})(this);

function CUTWORD(m) { const r = Math.round(65536 / m); return ({ 5: "a fifth", 10: "a tenth", 20: "a twentieth" })[r] || ("1/" + r); }
(function (root) {
  "use strict";
  const X = root.TinyX, Tiny = root.Tiny;

  root.TinyStops = function (api) {
    const M = () => api.M;
    const steps = () => api.rec().steps;
    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
    const fmt = n => api.fmt(n);
    const q = t => api.chip(t);
    const XMAX = 1 << 26;
    const distOf = (st, w) => X.distAt(M(), st.logits, w == null ? api.S.wild : w);
    const markOf = m => { let h = m.chk | 0; for (const v of Tiny.TEMPS.concat([Tiny.MINP])) h = Math.imul(h ^ v, 0x01000193); return (h >>> 0).toString(16).padStart(8, "0").slice(0, 6); };
    const word = t => (M().pieces[t] || "").trim().toLowerCase();
    const ABSURD = [" spaceship", " volcano", " sandwich", " piano", " moon", " rocket", " pizza", " robot", " banana", " umbrella", " castle", " potato", " computer", " bicycle", " trumpet", " snowman", " spoon", " phone", " car", " sock", " octopus", " tractor", " guitar", " cheese"];
    const NOUNS = [" ball", " toy", " box", " tree", " park", " car", " cake", " apple", " book", " hat", " bird", " fish", " sun", " star", " rock", " water", " bed", " door", " sky", " bug", " nest", " house", " garden", " cookie", " flower", " kite", " boat", " train", " room", " bag", " cup", " shoe", " egg", " cave", " river", " lake", " hill", " sand", " leaf", " stick", " stone", " moon", " rain", " snow"];
    const PRONOUNS = new Set(["she", "he", "they", "her", "him", "his", "it", "them", "their", "said"]);
    const COMMON_CAPS = new Set(["the", "they", "he", "she", "it", "one", "once", "but", "then", "when", "a", "i", "we", "you", "his", "her", "there", "so", "and", "after", "every", "on", "in", "at", "this", "that", "what", "yes", "no", "oh", "wow", "let", "look", "can", "thank", "please", "come", "mom", "dad", "mommy", "daddy", "if", "as", "all", "my", "do", "don", "will", "now", "not", "today", "suddenly", "finally", "later", "soon", "from", "where", "why", "how", "who", "are", "is", "was", "be"]);

    function allowedCount(d) { let n = 0; for (let t = 0; t < d.e.length; t++) if (d.e[t]) n++; return n; }
    function firstSampled() { const s = steps(); for (let i = 0; i < s.length; i++) if (s[i].sampled) return i; return -1; }
    function landOn(d, r) { let c = 0; for (let t = 0; t < d.e.length; t++) { c += d.e[t]; if (c > r) return t; } return d.e.length - 1; }
    function pieceId(text) { const i = M().pieces.indexOf(text); return i >= 2 ? i : -1; }
    function seg(box, label, items, isOn, onPick) {
      if (!box._btns || box._btns.length !== items.length || box._btns[0].parentNode !== box) {
        box.textContent = "";
        if (label) box.appendChild(el("span", "seg-label", label));
        box._btns = items.map((name, i) => {
          const b = el("button");
          b.type = "button";
          b.setAttribute("role", "radio");
          b.textContent = name;
          b.addEventListener("click", () => onPick(i));
          return box.appendChild(b);
        });
      }
      box._btns.forEach((b, i) => b.setAttribute("aria-checked", isOn(i) ? "true" : "false"));
    }
    function refocus(box, fn) {
      const a = document.activeElement;
      const inside = a && box.contains(a) && a.parentNode && a.parentNode.dataset && a.parentNode.dataset.k;
      const idx = inside ? Array.prototype.indexOf.call(a.parentNode.children, a) : -1;
      const pid = inside ? a.parentNode.dataset.k : null;
      fn();
      if (pid) {
        const p = box.querySelector(`[data-k="${pid}"]`);
        if (p && p.children[idx]) p.children[idx].focus({ preventScroll: true });
      }
    }
    function example(me, finder) {
      me._noteAt = -1;
      api.whenDone(() => {
        const i = finder();
        if (i >= 0 && i !== api.index()) { me._noteAt = i; api.jump(i); }
        if (me.update) me.update();
      });
    }
    function movedNote(me, id) {
      const n = document.getElementById(id);
      if (!n) return;
      n.textContent = me._noteAt >= 0 && api.index() === me._noteAt ? `The story has been moved to piece ${me._noteAt + 1} to show a good example. Step anywhere with ← and →.` : "";
    }
    function isNameAt(s, t) {
      if (t < 1 || t > s.length) return false;
      const p = M().pieces[s[t - 1].tok] || "";
      if (!/^ [A-Z][a-z]{2,}$/.test(p) || COMMON_CAPS.has(p.trim().toLowerCase())) return false;
      const prev = t >= 2 ? (M().pieces[s[t - 2].tok] || "") : "";
      return !(t === 1 || /[.!?"\n]\s*$/.test(prev));
    }

    const stops = [];

    stops.push({
      title: "It only ever guesses the next piece",
      overlay: "none",
      text: () => `
        <p>tiny never plans a story. It does one small job, over and over: it reads everything written so far and gives every possible next <b>piece</b> (a word, or a bit of one: stop 2 shows how) a score. The scores become chances, it rolls a weighted dice, and the winner goes on the end. Then it does it all again.</p>
        <p>The beginning, the middle and "happily ever after" all come from repeating that one guess. The story's number sets up the dice, so the same number always rolls the same way: here, and on the Pico (the little Raspberry Pi Pico board with a 1.3 inch screen that runs this very same AI), word for word.</p>`,
      mount(box) {
        const me = this;
        me._roll = null;
        box.innerHTML = `<p class="poke-title">The dice roll for the highlighted piece</p><div id="s1body"></div>
          <div class="row-btns"><button class="btn" type="button" id="s1roll">Roll again</button><button class="btn" type="button" id="s1go" hidden></button><button class="btn quiet" type="button" id="s1step">Next piece</button></div>
          <p class="moved" id="s1moved"></p>
          <p class="hint">Each stretch is a piece it might pick; wider is likelier. The striped end is every piece too unlikely to pick, so the dice never lands there. (The dot in <span class="chip"><span class="sp">·</span>the</span> means the piece starts with a space.)</p>`;
        box.querySelector("#s1step").addEventListener("click", () => api.stepBy(1));
        box.querySelector("#s1roll").addEventListener("click", () => {
          const st = api.step();
          if (!st || !st.sampled) return;
          const d = distOf(st), r = Math.floor(Math.random() * d.tot);
          me._roll = { rec: api.rec(), i: api.index(), r, tok: landOn(d, r) };
          me.update();
        });
        box.querySelector("#s1go").addEventListener("click", () => {
          if (!me._roll) return;
          const r = me._roll;
          me._roll = null;
          if (api.branch(r.i, r.tok)) api.play();
        });
        example(me, () => {
          const s = steps();
          const ok = lim => { for (let i = 0; i < s.length; i++) { const st = s[i]; if (st.sampled && st.choices[0].p < lim && allowedCount(distOf(st)) >= 3) return i; } return -1; };
          const a = ok(0.5);
          if (a >= 0) return a;
          const b = ok(0.7);
          return b >= 0 ? b : firstSampled();
        });
      },
      update() {
        const body = document.getElementById("s1body"), st = api.step();
        if (!body || !st) return;
        movedNote(this, "s1moved");
        const roll = document.getElementById("s1roll"), go = document.getElementById("s1go");
        if (this._roll && (this._roll.rec !== api.rec() || this._roll.i !== api.index())) this._roll = null;
        go.hidden = true;
        if (!st.sampled) {
          const f = firstSampled();
          body.innerHTML = `<p class="stop-inline">${q(st.tok)} was given to it as part of the opening, so there was no roll for it.</p>` +
            (f >= 0 ? `<div class="row-btns"><button class="btn" type="button" id="s1first">Go to its first real pick</button></div>` : "");
          const b = document.getElementById("s1first");
          if (b) b.addEventListener("click", () => api.jump(f));
          roll.disabled = true;
          return;
        }
        roll.disabled = false;
        const m = M(), d = distOf(st);
        const real = st.rng !== undefined ? st.rng % d.tot : 0;
        const diceTok = landOn(d, real);
        const forced = api.rec().forced.some(f => f.pos === st.pos);
        const point = this._roll ? this._roll.r : real;
        const winner = this._roll ? this._roll.tok : (forced ? diceTok : st.tok);
        let segs = "";
        for (let t = 0; t < m.vocab; t++) {
          if (!d.e[t]) continue;
          const w = d.e[t] / d.rawTot;
          const lab = w > 0.07 ? (t === 0 ? "the end" : m.pieces[t] === "\n" ? "new line" : api.esc(m.pieces[t].replace(/^ /, "·"))) : "";
          segs += `<span class="${t === winner ? "lit" : ""}" data-flex="${w.toFixed(5)}" title="${api.esc(m.pieces[t] || "the end")} ${api.pct(d.raw[t] / d.rawTot)}">${lab}</span>`;
        }
        const rest = (d.rawTot - d.tot) / d.rawTot;
        if (rest > 0.0005) segs += `<span class="off" data-flex="${rest.toFixed(5)}" title="Too unlikely to pick: ${api.pct(rest)} in all">${rest > 0.09 ? "too unlikely" : ""}</span>`;
        const pw = d.e[winner] / d.rawTot;
        let msg;
        if (this._roll) {
          msg = this._roll.tok === st.tok ? `Rolled again: ${q(st.tok)} again. The wider its stretch, the more often that happens: here ${api.pct(d.e[winner] / d.tot)} of rolls.`
            : `Rolled again: ${q(this._roll.tok)} this time (the real story got ${q(st.tok)}).`;
          if (this._roll.tok !== st.tok) { go.hidden = false; go.innerHTML = `See where the story goes with ${q(this._roll.tok)}`; }
        } else if (forced) msg = `The dice landed on ${q(diceTok)}, but you made it take ${q(st.tok)} instead. Everything after it is a new story.`;
        else msg = `The dice landed on ${q(st.tok)}, so that's what tiny wrote. ${rest > 0.005 ? `Its stretch is ${api.pct(pw)} of the bar. The dice can't land on the striped end, so its real chance was a bit better: ${api.pct(d.e[winner] / d.tot)}.` : `It had a ${api.pct(pw)} chance.`} Press "Roll again" to throw it once more.`;
        body.innerHTML = `<div class="dice">${segs}<i class="needle" data-left="${(point / d.rawTot * 100).toFixed(2)}"></i></div><p class="stop-inline">${msg}</p>`;
      },
    });

    stops.push({
      title: "Words come in pieces",
      overlay: "none",
      text: () => `
        <p>tiny doesn't read letters or whole words. It reads <b>pieces</b>. Before tiny learned anything, a simple counting program started from single letters and kept gluing together the pair it saw most often, until it had ${fmt(M().vocab)} pieces. Words that were common in its stories got a piece of their own (dinosaur names were everywhere); rarer words are built from smaller bits.</p>
        <p>A dot, as in <span class="chip"><span class="sp">·</span>the</span>, means a space at the front of the piece, and a dot alone is just a space. Each piece is really just a number, its id, and that number is all tiny ever sees.</p>`,
      mount(box) {
        box.innerHTML = `<p class="poke-title">Type anything and see how tiny splits it</p>
          <input class="tok-in" id="s2in" type="text" spellcheck="false" autocomplete="off" maxlength="2000" aria-label="Text to split into pieces">
          <div class="samples" id="s2s"></div><div class="tok-chips" id="s2out"></div><p class="hint" id="s2n"></p>`;
        const inp = box.querySelector("#s2in");
        const samples = [["A story opening", "Once upon a time, a stegosaurus found a shiny egg."], ["Dinosaur names", "The pachycephalosaurus and the velociraptor"], ["A made-up word", "Grumblewocket the dinosaur"], ["With numbers", "In 2026 she laid 3 eggs!"], ["With an emoji", "Rawr \u{1F996} said the T. rex"]];
        const sb = box.querySelector("#s2s");
        const buttons = [];
        const run = () => {
          for (const b of buttons) b.setAttribute("aria-pressed", b.dataset.text === inp.value ? "true" : "false");
          const all = api.TK.encode(inp.value), ids = all.slice(0, 120);
          const unknown = [];
          for (const ch of inp.value) {
            const c = ch.codePointAt(0);
            if (!((c >= 32 && c < 127) || ch === "\n" || "\u201c\u201d\u2018\u2019\u2014\u2013\u2026\u00a0\t\r".indexOf(ch) >= 0) && unknown.indexOf(ch) < 0) unknown.push(ch);
          }
          const out = box.querySelector("#s2out");
          out.innerHTML = ids.map(t => `<span class="tok-chip">${q(t)}<small>${t}</small></span>`).join("") +
            unknown.map(ch => `<span class="tok-chip unknown"><span class="chip special">?</span><small>${api.esc(ch)}</small></span>`).join("");
          const letters = Array.from(inp.value).length;
          let msg = ids.length ? `${all.length} piece${all.length === 1 ? "" : "s"} for ${letters} character${letters === 1 ? "" : "s"}. The number under each is its id.${all.length > ids.length ? ` Only the first ${ids.length} are shown.` : ""}` : "Type something above.";
          if (unknown.length) msg += ` The ? chip: tiny has no piece for ${unknown.map(c => api.esc(c)).join(" ")}, so it reads ${unknown.length === 1 ? "it" : "them"} as a plain space.`;
          box.querySelector("#s2n").innerHTML = msg;
        };
        for (const [name, txt] of samples) {
          const b = el("button", "btn quiet", api.esc(name));
          b.type = "button";
          b.dataset.text = txt;
          b.addEventListener("click", () => { inp.value = txt; run(); });
          sb.appendChild(b);
          buttons.push(b);
        }
        inp.value = samples[0][1];
        inp.addEventListener("input", run);
        run();
      },
    });

    stops.push({
      title: "A weight is one number that gets multiplied",
      overlay: "none",
      text: () => {
        const W = X.weightCount(M());
        return `
        <p>Everything tiny knows is stored in <b>${fmt(W)} numbers</b> called weights. No person chose them: they were set by <b>training</b>, which means guessing at real stories and being corrected, over and over (stop 10). Each is squeezed into one byte, a whole number from −127 to 127, so the weights take ${fmt(W)} bytes: about ${fmt(W / 1000)} KB. The whole file is ${fmt(M().size / 1000)} KB; the rest is the list of pieces, a few small tables, and a scale for each row of weights that says how big its numbers really are.</p>
        <p>A weight does one thing: it gets <b>multiplied</b> by a number on its way through tiny (stops 4 and 5 show where those come from), and lots of those results are added up. Big and positive means "push up". Negative means "push down". Near zero means "ignore this".</p>`;
      },
      mount(box) {
        const m = M();
        box.innerHTML = `<div class="wgrid"><canvas class="wcanvas" id="s3c" tabindex="0" aria-label="A block of real weights. Arrow keys or tap to read one."></canvas>
          <div class="wread"><p class="poke-title">A 64 × 64 block of tiny's real weights</p><div id="s3r"></div><div class="row-btns"><button class="btn quiet" type="button" id="s3one">Read a random one</button></div></div></div>
          <p class="poke-title mt10">All ${fmt(X.weightCount(m))} weights, by value</p><canvas class="hist" id="s3h"></canvas>
          <div class="hist-axis"><span>−127</span><span>0</span><span>127</span></div><p class="hint" id="s3hn"></p>`;
        const W = m.layer[0].wq, n = Math.min(W.rows, 64), cols = Math.min(W.cols, 64), Z = 6;
        const cv = box.querySelector("#s3c");
        cv.width = cols * Z; cv.height = n * Z;
        const g = cv.getContext("2d");
        const base = document.createElement("canvas");
        base.width = cols; base.height = n;
        const bg = base.getContext("2d"), img = bg.createImageData(cols, n);
        for (let r = 0; r < n; r++) for (let c = 0; c < cols; c++) {
          const v = W.q[r * W.cols + c] / 127, a = Math.min(1, Math.abs(v) * 1.4), o = (r * cols + c) * 4;
          const col = v >= 0 ? api.AMBER : api.LICHEN, b0 = [17, 35, 42];
          for (let k = 0; k < 3; k++) img.data[o + k] = Math.round(b0[k] + (col[k] - b0[k]) * a);
          img.data[o + 3] = 255;
        }
        bg.putImageData(img, 0, 0);
        let sel = [Math.floor(n / 3), Math.floor(cols / 2)];
        const read = () => {
          const v = W.q[sel[0] * W.cols + sel[1]];
          box.querySelector("#s3r").innerHTML = `<span class="big ${v < 0 ? "neg" : "pos"}">${v < 0 ? "−" + Math.abs(v) : v}</span>One of the ${fmt(n * cols)} weights in this square (row ${sel[0] + 1}, column ${sel[1] + 1}). Tap any square, or use the arrow keys, to read another. Amber is positive, green negative, dark near zero.`;
          g.imageSmoothingEnabled = false;
          g.drawImage(base, 0, 0, cols * Z, n * Z);
          g.lineWidth = 3; g.strokeStyle = "#0d1a1f";
          g.strokeRect(sel[1] * Z - 2.5, sel[0] * Z - 2.5, Z + 5, Z + 5);
          g.lineWidth = 2; g.strokeStyle = "#ffffff";
          g.strokeRect(sel[1] * Z - 1, sel[0] * Z - 1, Z + 2, Z + 2);
        };
        cv.addEventListener("click", e => {
          const r = cv.getBoundingClientRect();
          sel = [Math.min(n - 1, Math.floor((e.clientY - r.top) / r.height * n)), Math.min(cols - 1, Math.floor((e.clientX - r.left) / r.width * cols))];
          read();
        });
        cv.addEventListener("keydown", e => {
          const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
          if (!d) return;
          const ns = [sel[0] + d[0], sel[1] + d[1]];
          if (ns[0] < 0 || ns[0] >= n || ns[1] < 0 || ns[1] >= cols) return;
          sel = ns;
          read();
          e.preventDefault();
          e.stopPropagation();
        });
        box.querySelector("#s3one").addEventListener("click", () => { sel = [Math.floor(Math.random() * n), Math.floor(Math.random() * cols)]; read(); });
        read();
        const counts = new Float64Array(255);
        const add = w => { for (let i = 0; i < w.q.length; i++) counts[w.q[i] + 127]++; };
        add(m.emb);
        for (const Ly of m.layer) for (const k of ["wq", "wk", "wv", "wo", "w1", "w3", "w2"]) add(Ly[k]);
        let tot = 0, mx = 0;
        for (let i = 0; i < 255; i++) { tot += counts[i]; mx = Math.max(mx, counts[i]); }
        this._hist = { counts, mx };
        let half = 0, near = counts[127];
        while (near < tot / 2 && half < 127) { half++; near += counts[127 - half] + counts[127 + half]; }
        box.querySelector("#s3hn").textContent = `Half of them are between −${half} and ${half}, bunched around zero. The spikes at the two ends are there because the biggest weight in every row is stored as 127 or −127, and the rest of its row is measured against it.`;
        requestAnimationFrame(() => this.drawHist());
      },
      drawHist() {
        const c = document.getElementById("s3h");
        if (!c || !this._hist) return;
        const { g, w, h } = api.prep(c), { counts, mx } = this._hist, bw = w / 255;
        for (let i = 0; i < 255; i++) {
          const v = i - 127, bh = counts[i] / mx * (h - 2);
          g.fillStyle = api.rgba(v < 0 ? api.LICHEN : api.AMBER, 0.85);
          g.fillRect(i * bw, h - bh, Math.max(1, bw - 0.3), bh);
        }
      },
      update() { this.drawHist(); },
    });

    stops.push({
      title: "Each piece becomes a list of numbers",
      overlay: "none",
      text: () => `
        <p>First, each piece is swapped for its own list of <b>${M().dim} numbers</b> from a big table: ${fmt(M().vocab)} rows of ${M().dim}, which is ${fmt(M().vocab * M().dim)} of the weights. Think of the list as a position: a map needs 2 numbers to say where a place is, and tiny uses ${M().dim} to say where a piece is. This list is where the piece's <b>running note</b> starts: tiny's layers will read it and keep adding to it (stop 5).</p>
        <p>Training pushes pieces that turn up in the same kinds of places towards each other. So a piece's nearest neighbours tend to be used like it, even opposites such as happy and sad: tiny only learns where pieces are used, not what they mean.</p>`,
      mount(box) {
        box.innerHTML = `<p class="poke-title">Pick a piece</p><div class="pickrow" id="s4p"></div>
          <p class="now" id="s4now"></p><canvas class="strip tall" id="s4s"></canvas>
          <p class="poke-title mt7">Its nearest neighbours <span class="sub">(tap one to hop to it)</span></p><div class="nbrs" id="s4n"></div>
          <p class="hint">The score compares the two lists: 1 would mean their numbers go up and down together exactly, 0 that they have nothing in common.</p>`;
        this._sel = -1;
        this._own = false;
        this._key = "";
      },
      chips() {
        const m = M(), key = api.S.n + "|" + api.S.who + "|" + api.S.wild + "|" + m.label + "|" + steps().length;
        if (this._key === key && this._chips) return this._chips;
        const cands = [], seen = new Set(), isDino = new Set();
        const add = (t, dino) => { if (t >= 2 && api.wordLike(t) && !seen.has(t)) { seen.add(t); cands.push(t); if (dino) isDino.add(t); } };
        for (const w of [" mom", " big", " happy", " sad", " friend", " tree", " dinosaur", " egg", " little", " ran", " play", " roar", " dad", " ball", " park", " sun", " small", " loud"]) add(pieceId(w), false);
        for (const p of m.prompts) if (p.toks.length) add(p.toks[p.toks.length - 1], true);
        for (const s of steps().slice(0, 80)) add(s.tok, false);
        const scored = cands.map(t => {
          const nb = X.neighbours(m, t, 5, x => !api.wordLike(x));
          return { t, q: nb.length ? nb.reduce((a, b) => a + b.sim, 0) / nb.length : 0, dino: isDino.has(t) };
        }).sort((a, b) => b.q - a.q);
        const out = [];
        let dinos = 0;
        for (const c of scored) {
          if (c.dino && dinos >= 3) continue;
          if (c.dino) dinos++;
          out.push(c.t);
          if (out.length >= 7) break;
        }
        this._key = key;
        this._chips = out;
        return out;
      },
      update() {
        const box = document.getElementById("s4p");
        if (!box) return;
        const me = this, opts = this.chips();
        if (this._sel < 0 || (!this._own && opts.indexOf(this._sel) < 0)) this._sel = opts.length ? opts[0] : 2;
        box.innerHTML = "";
        opts.forEach(t => {
          const b = document.createElement("span");
          b.innerHTML = api.chip(t, "button", ` type="button" aria-pressed="${t === me._sel}"`);
          const btn = b.firstChild;
          btn.addEventListener("click", () => { me._sel = t; me._own = true; me.update(); });
          box.appendChild(btn);
        });
        const t = this._sel;
        document.getElementById("s4now").innerHTML = `Now showing ${q(t)}: its ${M().dim} numbers, amber above zero and green below.`;
        api.drawStrip(document.getElementById("s4s"), X.embedRow(M(), t));
        const nb = X.neighbours(M(), t, 6, x => !api.wordLike(x));
        const nbox = document.getElementById("s4n");
        nbox.innerHTML = "";
        for (const n of nb) {
          const s = document.createElement("span");
          s.innerHTML = api.chip(n.tok, "button", ' type="button"');
          const btn = s.firstChild;
          btn.addEventListener("click", () => { me._sel = n.tok; me._own = true; me.update(); });
          nbox.appendChild(btn);
          nbox.appendChild(el("span", "bar", `<i data-w="${(Math.max(0, n.sim) * 100).toFixed(1)}"></i>`));
          nbox.appendChild(el("span", "v", n.sim.toFixed(2)));
        }
      },
    });

    stops.push({
      title: "Layers add to a running note",
      overlay: "none",
      text: () => `
        <p>From here on, a piece's ${M().dim} numbers are its <b>running note</b>. tiny has ${M().layers} <b>layers</b>, one after another. Each one reads the note, works something out, and <b>adds</b> what it found back on. A layer never wipes the note clean; it can only add, though what it adds may cancel out something from before. Every layer has two parts, attention and detectors, which stops 6 and 7 open up.</p>
        <p>Only after the last layer is the note turned into a score for every piece. But we can peek early, reading the note after each layer as if it were the last. The early guesses are often wrong, and the later ones settle.</p>
        <p class="aside">After layer 1 it often "guesses" the piece that just went in, and looks very sure. That's because the note started out as that piece's own list (stop 4), and there's little else in it yet.</p>`,
      mount(box) {
        box.innerHTML = `<p class="poke-title" id="s5t"></p><div class="lens" id="s5l"></div><p class="moved" id="s5moved"></p>
          <p class="hint">The outlined piece is the one it really picked. To move one piece on, press → on the keyboard, or the small ▶ just right of the big play button at the bottom.</p>`;
        example(this, () => {
          const m = M(), s = steps(), L = m.layers;
          let best = -1, bs = -1;
          for (let i = 0; i < Math.min(s.length, 220); i++) {
            const st = s[i];
            if (!st.sampled || st.choices[0].tok !== st.tok) continue;
            const ps = st.info.layers.map(Ly => { const d = X.distAt(m, X.lensLogits(m, Ly.resid), api.S.wild); return d.raw[st.tok] / d.rawTot; });
            const first = X.lensTop(m, st.info.layers[0].resid, api.S.wild, 1)[0].tok;
            let rises = 0;
            for (let l = 1; l < L; l++) if (ps[l] >= ps[l - 1] - 0.02) rises++;
            const sc = ps[L - 1] - ps[0] + (first !== st.tok ? 0.25 : 0) + 0.1 * rises / Math.max(1, L - 1) + (api.wordLike(st.tok) ? 0.1 : 0);
            if (ps[L - 1] >= 0.35 && sc > bs) { bs = sc; best = i; }
          }
          return best;
        });
      },
      update() {
        const box = document.getElementById("s5l"), st = api.step();
        if (!box || !st) return;
        movedNote(this, "s5moved");
        const m = M(), L = m.layers;
        document.getElementById("s5t").innerHTML = `Reading the note for ${q(st.info.tok)} (the piece going in) to choose what comes next, it would guess:`;
        box.innerHTML = st.info.layers.map((Ly, l) => {
          const top = X.lensTop(m, Ly.resid, api.S.wild, 3);
          return `<span class="lbl">After layer ${l + 1}${l === L - 1 ? ": its real guess" : ""}</span><span class="gs">${top.map(x => `<span class="g${x.tok === st.tok ? " hit" : ""}">${q(x.tok)}<small>${api.pct(x.p)}</small></span>`).join("")}</span>`;
        }).join("");
      },
    });

    stops.push({
      title: "Attention: looking back",
      overlay: "arcs",
      text: () => `
        <p><b>Attention</b> is the first part of every layer: how tiny looks back. Each layer has ${M().heads} <b>heads</b>, and each one:</p>
        <ul class="steps"><li><b>Scores</b> every earlier piece, comparing what the head is looking for with what each piece offers. A piece's place in the story counts too, so "just before" differs from "long ago".</li>
        <li>Turns the scores into <b>shares that add up to exactly 1</b>: 100% of its attention, spread over the past.</li>
        <li><b>Mixes in</b> what those pieces carry, in those shares, and adds it to the running note.</li></ul>
        <p class="aside">The amber lines on the story show this. Tap any word to see what tiny looked at while picking it.</p>`,
      mount(box) {
        box.innerHTML = `<div id="s6k"></div><div class="segrow"><div class="seg" data-k="l" id="s6l"></div><div class="seg" data-k="h" id="s6h"></div></div>
          <p class="moved" id="s6moved"></p><div id="s6sh"></div>`;
        const me = this;
        me._kinds = null;
        me._noteAt = -1;
        api.whenDone(() => {
          me._kinds = me.kinds();
          const nk = me._kinds.find(k => k.kind === "name");
          if (nk) { api.select(nk.l, nk.h); if (nk.at >= 0 && nk.at !== api.index()) { me._noteAt = nk.at; api.jump(nk.at); } }
          else {
            const s = steps();
            let at = -1;
            for (let i = 0; i < s.length; i++) if (s[i].sampled && PRONOUNS.has(word(s[i].tok))) { at = i; break; }
            if (at >= 0 && at !== api.index()) { me._noteAt = at; api.jump(at); }
          }
          me.renderKinds();
          me.update();
        });
      },
      kinds() {
        const m = M(), s = steps(), L = m.layers, H = m.heads, N = L * H;
        const prev = new Float64Array(N), start = new Float64Array(N), mass = new Float64Array(N);
        let cnt = 0, base = 0;
        const names = [];
        for (let t = 1; t <= s.length; t++) if (isNameAt(s, t)) names.push(t);
        for (let i = 3; i < s.length; i++) {
          const info = s[i].info, pos = info.pos;
          let nb = 0;
          for (const t of names) if (t <= pos) nb++;
          base += nb / (pos + 1);
          cnt++;
          for (let l = 0; l < L; l++) for (let h = 0; h < H; h++) {
            const a = info.layers[l].heads[h], k = l * H + h;
            prev[k] += a[pos];
            start[k] += a[0];
            let ms = 0;
            for (const t of names) if (t <= pos) ms += a[t];
            mass[k] += ms;
          }
        }
        if (!cnt) return [];
        const out = [], used = new Set();
        if (names.length >= 2 && base > 0) {
          let bk = -1, bl = 0;
          for (let k = 0; k < N; k++) { const lift = mass[k] / base; if (mass[k] / cnt >= 0.12 && lift > bl) { bl = lift; bk = k; } }
          if (bk >= 0 && bl >= 2.5) {
            const l = Math.floor(bk / H), h = bk % H;
            let at = -1, aw = 0;
            for (let i = 3; i < s.length; i++) {
              const a = s[i].info.layers[l].heads[h], pos = s[i].info.pos;
              let top = 0;
              for (let t = 1; t <= pos; t++) if (a[t] > a[top]) top = t;
              const w = a[top] * (PRONOUNS.has(word(s[i].tok)) ? 1.5 : 1);
              if (names.indexOf(top) >= 0 && s[i].sampled && w > aw) { aw = w; at = i; }
            }
            out.push({ kind: "name", l, h, at, label: "Finds names" });
            used.add(bk);
          }
        }
        const pick = (arr, min) => { let bk = -1, bv = 0; for (let k = 0; k < N; k++) if (!used.has(k) && arr[k] / cnt > bv) { bv = arr[k] / cnt; bk = k; } return bv >= min ? bk : -1; };
        const pk = pick(prev, 0.35);
        if (pk >= 0) { out.push({ kind: "prev", l: Math.floor(pk / H), h: pk % H, at: -1, label: "Looks at the piece just before" }); used.add(pk); }
        const sk = pick(start, 0.45);
        if (sk >= 0) { out.push({ kind: "start", l: Math.floor(sk / H), h: sk % H, at: -1, label: "Rests on the start mark" }); used.add(sk); }
        return out;
      },
      renderKinds() {
        const box = document.getElementById("s6k");
        if (!box || !this._kinds) return;
        if (!this._kinds.length) { box.innerHTML = ""; return; }
        box.innerHTML = `<p class="poke-title">${this._kinds.length > 1 ? "Heads whose job is easy to see" : "A head whose job is easy to see"} <span class="sub">(nobody gave it to ${this._kinds.length > 1 ? "them" : "it"})</span></p><div class="row-btns kinds"></div>`;
        const row = box.querySelector(".kinds");
        for (const k of this._kinds) {
          const b = el("button", "btn quiet", `${k.label} <small>layer ${k.l + 1}, head ${k.h + 1}</small>`);
          b.type = "button";
          b.addEventListener("click", () => { api.select(k.l, k.h); if (k.at >= 0) api.jump(k.at); });
          row.appendChild(b);
        }
      },
      update() {
        const lb = document.getElementById("s6l"), hb = document.getElementById("s6h");
        if (!lb) return;
        movedNote(this, "s6moved");
        const S = api.S, m = M();
        const poke = lb.parentNode.parentNode;
        refocus(poke, () => {
          seg(lb, "Layer", ["All"].concat(Array.from({ length: m.layers }, (_, i) => String(i + 1))), i => S.layer === i - 1, i => api.select(i - 1, -1));
          if (S.layer < 0) { hb.textContent = ""; hb.appendChild(el("span", "seg-label", "Pick a layer, then a head")); }
          else seg(hb, "Head", ["All"].concat(Array.from({ length: m.heads }, (_, i) => String(i + 1))), i => S.head === i - 1, i => api.select(S.layer, i - 1));
        });
        const st = api.step(), box = document.getElementById("s6sh");
        if (!st) return;
        const L = st.info.layers, n = st.info.pos + 1, w = new Float32Array(n);
        let c = 0;
        for (let l = 0; l < L.length; l++) {
          if (S.layer >= 0 && l !== S.layer) continue;
          for (let h = 0; h < L[l].heads.length; h++) {
            if (S.layer >= 0 && S.head >= 0 && h !== S.head) continue;
            for (let t = 0; t < n; t++) w[t] += L[l].heads[h][t];
            c++;
          }
        }
        for (let t = 0; t < n; t++) w[t] /= c || 1;
        const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => w[b] - w[a]).slice(0, 4);
        const s = steps();
        const tokAt = t => t === 0 ? 1 : s[t - 1].tok;
        let rest = 1, rows = "", stack = "";
        const cols = ["#f3b14c", "#d9a04a", "#bf8f48", "#a57e45"];
        order.forEach((t, k) => {
          rest -= w[t];
          const back = n - t;
          rows += `${q(tokAt(t))}<span class="bar"><i data-w="${(w[t] * 100).toFixed(1)}"></i></span><span class="v">${api.pct(w[t])}</span><small>${t === 0 ? "the start mark" : back === 1 ? "the piece just before" : back + " pieces back"}</small>`;
          stack += `<i data-w="${(w[t] * 100).toFixed(2)}" data-bg="${cols[k]}"></i>`;
        });
        stack += `<i class="rest" data-w="${(Math.max(0, rest) * 100).toFixed(2)}"></i>`;
        const who = S.layer < 0 ? "all the heads together" : S.head < 0 ? `layer ${S.layer + 1}'s heads together` : `head ${S.head + 1} of layer ${S.layer + 1}`;
        box.innerHTML = `<p class="stop-inline mt6">${st.sampled ? `Picking ${q(st.tok)}` : `At ${q(st.tok)}, which was given to it`}, ${who} gave the biggest shares to:</p><div class="shares">${rows}</div>
          <div class="stack">${stack}</div><p class="hint">The whole bar is 100%. The pale end is the other ${Math.max(0, n - order.length)} earlier pieces put together: ${api.pct(Math.max(0, rest))}.</p>`;
      },
    });

    stops.push({
      title: "Detectors: the feed-forward part",
      overlay: "det",
      text: () => `
        <p>The second part of every layer is ${fmt(M().hidden)} little <b>detectors</b> (people call it the feed-forward part). Each does two multiply-and-add sums of the running note. One is a <b>gate</b>: positive opens the detector, negative keeps it nearly shut. The other says what to pass on. What comes out can be positive or negative (amber or green here), and it's added back to the note.</p>
        <p>Nobody tells a detector what to look for. Each drifts into a job during training because that helped with guessing.</p>`,
      mount(box) {
        box.innerHTML = `<p class="poke-title" id="s7h"></p><div class="detrows" id="s7r"></div>
          <div class="row-btns"><button class="btn" type="button" id="s7b">Follow the brightest</button><button class="btn quiet" type="button" id="s7c">Show the attention lines instead</button></div>
          <div id="s7t"></div><div id="s7sum"></div>
          <p class="hint">Tap a dot to follow that detector: the story then glows on every piece it fired for.</p>`;
        const brightest = () => {
          const st = api.step();
          if (!st) return null;
          let best = null;
          st.info.layers.forEach((L, l) => {
            const sc = api.rec().scale[l] || 1;
            for (let j = 0; j < L.neurons.length; j++) { const v = Math.abs(L.neurons[j]) / sc; if (!best || v > best.v) best = { l, j, v }; }
          });
          return best;
        };
        box.querySelector("#s7b").addEventListener("click", () => { const b = brightest(); if (b) { api.S.overlay = "det"; api.setDet({ l: b.l, j: b.j }); } });
        box.querySelector("#s7c").addEventListener("click", () => { api.S.overlay = "arcs"; api.setDet(null); });
        this._built = false;
        api.whenDone(() => { if (!api.S.det) { const b = brightest(); if (b) { api.S.overlay = "det"; api.setDet({ l: b.l, j: b.j }); } } });
      },
      update() {
        const rows = document.getElementById("s7r"), st = api.step();
        if (!rows || !st) return;
        const m = M(), S = api.S;
        document.getElementById("s7h").innerHTML = `Detectors while tiny reads ${q(st.info.tok)} to choose what comes next (it chose ${q(st.tok)})`;
        if (!this._built || rows.children.length !== m.layers) {
          rows.innerHTML = "";
          for (let l = 0; l < m.layers; l++) {
            const r = el("div", "detrow", `<span>Layer ${l + 1}</span><canvas></canvas>`);
            const cv = r.querySelector("canvas");
            cv.addEventListener("click", e => {
              const g = cv._grid;
              if (!g) return;
              const b = cv.getBoundingClientRect();
              const col = Math.floor((e.clientX - b.left) / b.width * g.cols), row = Math.floor((e.clientY - b.top) / b.height * g.rows);
              const j = row * g.cols + col;
              if (j >= 0 && j < g.n) { S.overlay = "det"; api.setDet({ l, j }); }
            });
            rows.appendChild(r);
          }
          this._built = true;
        }
        st.info.layers.forEach((L, l) => {
          const cv = rows.children[l].querySelector("canvas");
          api.drawDots(cv, L.neurons, api.rec().scale[l] || 1);
          if (S.det && S.det.l === l && cv._grid) {
            const g = cv.getContext("2d"), grid = cv._grid;
            const cw = cv.width / grid.cols, ch = cv.height / grid.rows;
            const x = (S.det.j % grid.cols + 0.5) * cw, y = (Math.floor(S.det.j / grid.cols) + 0.5) * ch;
            g.strokeStyle = "#fff";
            g.lineWidth = Math.max(1.5, cw * 0.1);
            g.beginPath(); g.arc(x, y, Math.min(cw, ch) * 0.5, 0, 6.2832); g.stroke();
          }
        });
        const tb = document.getElementById("s7t"), sb = document.getElementById("s7sum");
        if (!S.det) { tb.innerHTML = ""; sb.innerHTML = ""; return; }
        const { l, j } = S.det, s = steps(), c = api.index();
        const items = [];
        for (let k = 0; k <= c && k < s.length; k++) items.push([k === 0 ? 1 : s[k - 1].tok, s[k].info.layers[l].neurons[j]]);
        const now = s[c].info.layers[l].neurons[j];
        const mx = Math.max(...items.map(x => Math.abs(x[1]))) || 1;
        const top = items.slice().sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 7);
        const way = v => v < 0 ? '<b class="neg">below zero (green)</b>' : '<b class="pos">above zero (amber)</b>';
        tb.innerHTML = `<p class="stop-inline mt7">Detector ${j + 1} of layer ${l + 1} is at ${Math.round(Math.abs(now) / mx * 100)}% of its strongest so far in this story, ${way(now)}. It fired most while reading:</p>
          <div class="dettop">${top.map(([t, v]) => `<span class="g">${q(t)}<small class="${v < 0 ? "neg" : "pos"}">${Math.round(Math.abs(v) / mx * 100)}%</small></span>`).join("")}</div>`;
        const info = s[c].info, Ly = info.layers[l], W = m.layer[l];
        const prev = l === 0 ? info.embed : info.layers[l - 1].resid;
        const x = new Array(m.dim);
        for (let i = 0; i < m.dim; i++) x[i] = Math.max(-XMAX, Math.min(XMAX, prev[i] + Ly.attOut[i]));
        const a = X.rmsnorm(x, m.dim).map(v => v / 2048);
        const sum = w => { let t = 0; const terms = []; for (let i = 0; i < m.dim; i++) { const wv = w.q[j * w.cols + i], p = a[i] * wv; t += p; terms.push([a[i], wv, p]); } return { t, terms }; };
        const G = sum(W.w1), V = sum(W.w3);
        const shown = G.terms.slice().sort((p, r) => Math.abs(r[2]) - Math.abs(p[2])).slice(0, 4);
        const f = v => (v < 0 ? "−" : "") + Math.abs(v).toFixed(2);
        const fb = v => (v < 0 ? "−" : "") + Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1);
        const fi = v => (v < 0 ? "−" : "") + Math.abs(v);
        const eq = shown.map(([av, wv]) => `<span class="term">${f(av)} × <span class="${wv < 0 ? "neg" : "pos"}">${fi(wv)}</span></span>`).join(" + ");
        sb.innerHTML = `<p class="poke-title mt9">Inside detector ${j + 1}: its gate sum, right now</p>
          <p class="stop-inline mt0">Each of the note's ${m.dim} numbers times one of the gate's weights, all added up. The four biggest:</p>
          <p class="eq">${eq} + <span class="more">${m.dim - 4} more</span> = <b>${fb(G.t)}</b></p>
          <p class="stop-inline">${G.t > 0 ? "Positive, so the gate is open and that number is kept" : "Negative, so the gate is nearly shut: that number is swapped for one close to 0"}. The other sum, with its own weights, came to ${fb(V.t)}. The two are multiplied together, so ${G.t > 0 ? "a good part of the signal gets through" : "hardly anything gets through"}.</p>`;
      },
    });

    stops.push({
      title: "How wild: sharper or flatter odds",
      overlay: "arcs",
      text: () => {
        const T = Tiny.TEMPS.map(t => (t / 256).toFixed(2));
        return `
        <p>Wildness doesn't change what tiny thinks, only how its scores become chances. Each score is <b>divided</b> by a number first, from ${T[0]} at wild 1 to ${T[T.length - 1]} at wild ${T.length}. Dividing by a small number stretches the gaps between scores, so the favourite gets a bigger share. The bigger the number, the less that happens, so long shots get more of a chance.</p>
        <p>There's also a <b>cut-off</b>: any piece less than ${CUTWORD(Tiny.MINP)} as likely as the favourite is never picked at all, so one unlucky roll can't derail the story. People who build these call wildness "temperature".</p>`;
      },
      mount(box) {
        box.innerHTML = `<p class="poke-title">Move the wildness for the highlighted piece</p><div class="seg" data-k="w" id="s8w"></div><div class="wildbars" id="s8b"></div>
          <p class="cutkey"><i></i>The green line is the cut-off. Pieces that don't reach it are faded and marked "never picked".</p><p class="moved" id="s8moved"></p><p class="hint" id="s8n"></p>`;
        this._w = api.S.wild;
        example(this, () => {
          const s = steps(), m = M();
          const find = w => {
            for (let i = 0; i < s.length; i++) {
              const st = s[i];
              if (!st.sampled) continue;
              const d = distOf(st, w), top = X.topOf(m, d, 6, false);
              if (top[0].p < 0.75 && top.filter(x => x.allowed).length >= 2 && top.some(x => !x.allowed)) return i;
            }
            return -1;
          };
          const a = find(api.S.wild);
          return a >= 0 ? a : find(0);
        });
      },
      update() {
        const wb = document.getElementById("s8w"), st = api.step();
        if (!wb || !st) return;
        movedNote(this, "s8moved");
        const me = this;
        refocus(wb.parentNode, () => seg(wb, "Wild", Array.from({ length: api.WILDS }, (_, i) => String(i + 1)), i => i === me._w, i => { me._w = i; me.update(); }));
        const m = M(), d = distOf(st, this._w);
        const ref = X.topOf(m, distOf(st), 6, false).map(x => x.tok);
        const topP = Math.max(...Array.from(d.raw)) / d.rawTot, cut = topP * Tiny.MINP / 65536;
        let shownP = 0;
        const rows = ref.map(t => {
          const p = d.raw[t] / d.rawTot, ok = d.e[t] > 0;
          shownP += p;
          return `<span class="${ok ? "" : "row-off"}">${q(t)}</span><span class="bar ${ok ? "" : "row-off"}"><i data-w="${(p * 100).toFixed(2)}"></i><b class="cut" data-left="${(cut * 100).toFixed(2)}"></b></span><span class="v">${api.pct(p)}</span><span class="tag">${ok ? "" : "never picked"}</span>`;
        }).join("");
        const other = Math.max(0, 1 - shownP);
        document.getElementById("s8b").innerHTML = rows + `<span class="other">everything else</span><span class="bar"><i class="rest" data-w="${(other * 100).toFixed(2)}"></i></span><span class="v">${api.pct(other)}</span><span class="tag">${ref.length && !d.e[ref[ref.length - 1]] ? "never picked" : ""}</span>`;
        document.getElementById("s8n").textContent = `This story was written at wild ${api.S.wild + 1}. Moving this doesn't change the story; use "wild" at the top for that. The same number at a different wildness gives a different story.`;
      },
    });

    stops.push({
      title: "Why it makes things up",
      overlay: "arcs",
      text: () => `
        <p>tiny has no list of facts and no idea what's true. It only has <b>patterns</b> of what usually comes next. If it seems to know something about dinosaurs, that's only because those words often sat together in its stories.</p>
        <p>So when something odd turns up, it doesn't stop and say "that's wrong". It asks "what usually comes next?" and carries on, building on whatever is there. Much bigger AIs do this too, and people call it "making things up".</p>`,
      mount(box) {
        const me = this;
        me._n = 0;
        box.innerHTML = `<p class="poke-title">Force a strange word into the story</p><div class="row-btns mt0"><button class="btn" type="button" id="s9f">Force a strange word here</button><button class="btn quiet" type="button" id="s9b" hidden>Back to the real story</button></div><div id="s9o"></div>`;
        box.querySelector("#s9f").addEventListener("click", () => {
          if (api.rec().forced.length) api.unbranch(true);
          const m = M(), s = steps();
          const ids = list => list.map(pieceId).filter(t => t >= 0);
          const nouns = new Set(ids(NOUNS));
          const absurd = ids(ABSURD);
          const slot = st => st && st.sampled && [st.tok].concat(X.topOf(m, distOf(st), 3, false).map(x => x.tok)).some(t => nouns.has(t));
          const i = api.index();
          let at = -1;
          for (let k = Math.max(0, i); k < s.length && at < 0; k++) if (slot(s[k])) at = k;
          for (let k = 0; k < i && at < 0; k++) if (slot(s[k])) at = k;
          if (at < 0) at = s[i] && s[i].sampled ? i : firstSampled();
          const st = s[at];
          if (!st) return;
          const d = distOf(st), top = X.topOf(m, d, 15, false).map(x => x.tok);
          const byOdds = arr => arr.filter(t => top.indexOf(t) < 0 && t !== st.tok).sort((a, b) => d.raw[a] - d.raw[b]);
          let pool = byOdds(absurd);
          if (pool.length < 3) pool = pool.concat(byOdds(Array.from(nouns)).filter(t => pool.indexOf(t) < 0));
          if (!pool.length) {
            for (let k = 2; k < m.vocab; k++) if (api.wordLike(k) && m.pieces[k].length > 4 && top.indexOf(k) < 0) pool.push(k);
            pool.sort((a, b) => d.raw[a] - d.raw[b]);
          }
          if (!pool.length) return;
          const t = pool[me._n % Math.min(pool.length, 6)];
          me._n++;
          me._movedTo = at !== i ? at : -1;
          if (api.branch(at, t)) api.whenAt(at + 16, r => { api.jump(Math.min(r.steps.length - 1, at + 15)); me.update(); });
        });
        box.querySelector("#s9b").addEventListener("click", () => api.unbranch(true));
      },
      update() {
        const o = document.getElementById("s9o");
        if (!o) return;
        const rec = api.rec(), back = document.getElementById("s9b");
        back.hidden = !rec.forced.length;
        if (!rec.forced.length) {
          o.innerHTML = `<p class="stop-inline">Press the button: tiny is made to write a strange word at the next place it was about to name a thing, and then it carries on by itself. Press it again for a different word.</p>`;
          return;
        }
        const f = rec.forced[rec.forced.length - 1], fi = f.index;
        const conf = (a, b) => {
          let s = 0, n = 0;
          for (let i = a; i < b && i < rec.steps.length; i++) { const st = rec.steps[i]; if (!st.sampled || !st.choices) continue; s += st.choices[0].p; n++; }
          return n ? s / n : null;
        };
        const before = conf(Math.max(0, fi - 15), fi), after = conf(fi + 1, fi + 16);
        const ff = rec.steps[fi], fd = ff && ff.logits ? distOf(ff) : null, fp = fd ? fd.raw[f.tok] / fd.rawTot : 0;
        let txt = (this._movedTo === fi ? `This went to piece ${fi + 1}, where tiny was about to name a thing, so a strange thing still fits the sentence. ` : "") +
          `It was made to write ${q(f.tok)} where it had picked ${q(f.was)}. tiny itself gave ${q(f.tok)} ${fp < 0.0001 ? "less than a 1 in 10,000" : "only a " + api.pct(fp)} chance there. `;
        const wrote = Math.min(15, rec.steps.length - 1 - fi);
        if (!rec.done && (after == null || wrote < 15)) txt += "Writing what comes next…";
        else if (after == null) txt += "The story ended there, so there's nothing after it to compare.";
        else {
          txt += `The story has moved on ${wrote} piece${wrote === 1 ? "" : "s"} so you can see what it wrote next; press ← to step back through it. `;
          txt += before == null ? "" : `How sure was it? Over the 15 pieces before, its favourite next piece had on average a ${api.pct(before)} chance; over the ${wrote} after, ${api.pct(after)}. `;
          if (before != null) txt += Math.abs(after - before) < 0.08 ? "About the same, even after something that makes no sense." : after > before ? "If anything, more sure of itself than before." : "A bit less sure for a while, but it never stops to question the odd word: it just builds on it.";
        }
        o.innerHTML = `<p class="stop-inline mt6">${txt}</p>`;
      },
    });

    stops.push({
      title: "How it learned, and how Claude compares",
      overlay: "arcs",
      text: () => {
        const W = X.weightCount(M()), F = api.facts(), Lt = F.latest, fin = Lt.step >= F.total;
        const read = F.perStep ? (F.perStep * Lt.step >= 1e6 ? `about ${(F.perStep * Lt.step / 1e6).toFixed(1)} million` : `about ${fmt(F.perStep * Lt.step)}`) : "";
        return `
        <p>tiny began as ${fmt(W)} random numbers and wrote gibberish. Then it was shown dinosaur stories: at every piece it guessed what came next, measured how wrong it was, and <b>every weight was nudged a tiny amount</b> towards the right answer. One round of that is a training <b>step</b>. ${fin ? `It did ${fmt(F.total)} steps.` : `This copy has done ${fmt(Lt.step)} of its ${fmt(F.total)} steps, so it's still learning.`}${F.perStep ? ` Each step it read about ${fmt(F.perStep)} pieces: ${read} ${fin ? "in all" : "so far"}.` : ""}${F.hours ? (fin ? ` Training took about ${F.hours} hours.` : ` The whole run takes about ${F.hours} hours.`) : ""} Nobody taught it grammar or dinosaurs; they came out of the nudging.</p>
        <p>Claude, the AI that built this page, works the same way at heart. It's a <b>transformer</b> too (the name for this design: layers of attention and detectors adding to a running note), and it also writes one predicted piece at a time. But it's vastly bigger (Anthropic hasn't published how big), it learned from far more text, and it was then trained further to be helpful and honest. That's how it can follow instructions, explain and write code, which tiny never will.</p>`;
      },
      mount(box) {
        const m = M(), W = X.weightCount(m), F = api.facts();
        const credit = F.data ? `tiny learned from ${api.esc(F.data)}.` : "tiny learned from the TinyStories collection of short stories (Ronen Eldan and Yuanzhi Li, 2023), with its animals and people turned into dinosaurs by a program.";
        box.innerHTML = `<p class="poke-title mt0">The same story at each stage of its training</p><div class="seg" data-k="m" id="s10m"></div><p class="hint" id="s10s"></p><div class="mini-text" id="s10t"></div>
          <div class="row-btns"><button class="btn quiet" type="button" id="s10o">Open Watch it learn</button></div>
          <p class="poke-title mt10">tiny and Claude, side by side</p><table class="cmp"><tbody>
          <tr><th></th><td><b>tiny</b></td><td><b>Claude</b></td></tr>
          <tr><th>What it does</th><td>Guesses the next piece, over and over</td><td>The same</td></tr>
          <tr><th>Built from</th><td>${m.layers} layers of attention and detectors</td><td>The same kinds of parts, far more of them</td></tr>
          <tr><th>Size</th><td>${fmt(W)} weights, one byte each</td><td>Not published; vastly more</td></tr>
          <tr><th>Learned from</th><td>Short dinosaur stories</td><td>A huge amount of text</td></tr>
          <tr><th>Then</th><td>Nothing else</td><td>Trained further to be helpful and honest</td></tr>
          <tr><th>Makes things up?</th><td>All the time</td><td>Sometimes, so it's trained to say when it isn't sure</td></tr>
          </tbody></table>
          <p class="credits">${credit} Lettering: Tiny Serif and Tiny Sans, cut down from Lora (The Lora Project Authors) and Fira Sans (The Mozilla Foundation and Telefonica), under the SIL Open Font License. This copy's mark is <b>${markOf(m)}</b>: any two copies with the same mark write the same stories.</p>`;
        box.querySelector("#s10o").addEventListener("click", () => api.go("learn"));
        this._m = api.models.indexOf(api.facts().latest);
        if (this._m < 0) this._m = api.models.length - 1;
      },
      live: true,
      update() {
        const mb = document.getElementById("s10m");
        if (!mb) return;
        const me = this, ms = api.models;
        refocus(mb.parentNode, () => seg(mb, "", ms.map(m => api.copyName(m, true)), i => i === me._m, i => { me._m = i; me.update(); }));
        const m = ms[this._m], e = api.plain(m);
        document.getElementById("s10s").textContent = `${api.copyName(m)}, ${api.stepsText(m)}. The slanted words were given to it.${this._m === 0 ? " Whole dinosaur names can turn up even in gibberish, because each one is a single piece (stop 2)." : ""}`;
        const given = Math.max(0, (e.plen || 1) - 1);
        let g = "", s = "";
        for (let i = 0; i < Math.min(e.toks.length, 60); i++) if (e.toks[i] >= 2) { if (i < given) g += m.pieces[e.toks[i]]; else s += m.pieces[e.toks[i]]; }
        const html = (g || s) ? `<i class="gv">${api.esc(g)}</i>${api.esc(s)}${e.toks.length > 60 ? "…" : ""}` : "…";
        const t = document.getElementById("s10t");
        if (t._h !== html) { t.innerHTML = html; t._h = html; }
      },
    });

    return stops;
  };
})(this);

(function () {
  "use strict";
  const X = window.TinyX, Tiny = window.Tiny, Dinos = window.Dinos;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const app = $("app"), storyEl = $("story"), areaEl = $("storyArea"), innerEl = $("storyInner");
  const arcLines = $("arcLines"), arcGlow = $("arcGlow"), arcsSvg = $("arcs");
  const SPEEDS = [{ name: "slow", ms: 950 }, { name: "steady", ms: 430 }, { name: "quick", ms: 150 }];
  const WILDS = Tiny.TEMPS.length;
  const FROM = (() => { try { return new URLSearchParams(location.search).get("from") || ""; } catch (e) { return ""; } })();
  const WALL = FROM === "wall", WALL_MS = 700, WALL_REST = 9000, WALL_RETRY = 30000;
  let wallTimer = 0;

  let B = null, M = null, TK = null, STOPS = [], TF = null;
  const S = { n: 4821, who: 1, wild: 2, mode: "stops", stop: 0, layer: -1, head: -1, playing: false, speed: 1, wideCursor: Infinity, bk: { kind: "attn", layer: 0, head: 0 }, overlay: "arcs", det: null, learnOpen: -1, returnTo: null };
  const fmt = n => Math.round(n).toLocaleString("en-GB");

  function trainingFacts() {
    const meta = (B.json && B.json.meta) || {};
    const latest = B.models.reduce((a, m) => (m.step > a.step ? m : a), B.models[0]);
    let total = +meta.total_steps || 0, source = total ? "meta" : "";
    if (!total) {
      const est = [];
      for (const m of B.models) { const k = /^p(\d+)$/.exec(m.label); if (k && +k[1] > 0 && m.step > 0) est.push(m.step * 100 / +k[1]); }
      if (est.length) { est.sort((a, b) => a - b); total = Math.round(est[Math.floor(est.length / 2)]); source = "labels"; }
    }
    if (!total || total < latest.step) { total = latest.step; source = source || "latest"; }
    return { total, latest, source, perStep: +meta.pieces_per_step || 0, hours: +meta.hours || 0, data: typeof meta.data === "string" ? meta.data : "" };
  }
  function copyName(m, short) {
    const f = TF.total ? m.step / TF.total : 1;
    if (m.label === "start" || m.step === 0) return short ? "Start" : "At the very start";
    if (m.step >= TF.total) return "Finished";
    if (m === TF.latest) {
      const lb = m.label && !/^(done|p\d+)$/.test(m.label) ? m.label : "so far";
      return lb.charAt(0).toUpperCase() + lb.slice(1);
    }
    const p = f * 100, t = p < 1 ? p.toFixed(1) : p < 10 ? (Math.round(p * 10) / 10).toString() : String(Math.round(p));
    if (short) return t + "%";
    return p >= 49 && p <= 51 ? "Half way" : t + "% of the way";
  }
  function copyFrac(m) { return TF.total ? Math.min(1, m.step / TF.total) : 1; }
  function stepsText(m, short) {
    if (short) return TF.total && m.step < TF.total ? `step ${fmt(m.step)} of ${fmt(TF.total)}` : `${fmt(m.step)} steps`;
    return TF.total && m.step < TF.total ? `after ${fmt(m.step)} of ${fmt(TF.total)} training steps` : `after ${fmt(m.step)} training steps`;
  }
  function wordLike(t) { const p = M.pieces[t]; return t >= 2 && /^ [A-Za-z]{3,}$/.test(p) && /[aeiouy]/i.test(p); }
  let stack = [];
  const cur = () => stack[stack.length - 1];

  function store(k, v) { if (FROM === "wall") return; try { localStorage.setItem("tiny." + k, JSON.stringify(v)); } catch (e) { } }
  function recall(k, d) { try { const v = localStorage.getItem("tiny." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }

  function pct(p) {
    if (p >= 0.995) return "100%";
    if (p >= 0.1) return Math.round(p * 100) + "%";
    if (p >= 0.01) return (p * 100).toFixed(1) + "%";
    if (p > 0) return "<1%";
    return "0%";
  }
  function chip(t, tag, extra) {
    tag = tag || "span";
    const ex = extra || "";
    if (t === 0) return `<${tag} class="chip special"${ex}>the end</${tag}>`;
    if (t === 1) return `<${tag} class="chip special"${ex}>start</${tag}>`;
    const p = M.pieces[t];
    if (p === "\n") return `<${tag} class="chip special"${ex}>new line</${tag}>`;
    const lead = p[0] === " ";
    return `<${tag} class="chip"${ex}>${lead ? '<span class="sp">·</span>' : ""}${esc(lead ? p.slice(1) : p)}</${tag}>`;
  }
  function plainText(t) { return t === 0 ? "" : (t === 1 ? "" : M.pieces[t]); }

  function lerpTone(l, L) {
    const a = [22, 47, 56], b = [47, 42, 29], f = L > 1 ? l / (L - 1) : 0;
    return "rgb(" + a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(",") + ")";
  }

  function prep(c) {
    const r = c.getBoundingClientRect();
    const d = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    return { g, w, h, d };
  }
  const AMBER = [243, 177, 76], LICHEN = [132, 201, 183];
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")"; }

  function drawStrip(c, vals) {
    const { g, w, h } = prep(c);
    if (!vals) return;
    let mx = 0;
    for (const v of vals) mx = Math.max(mx, Math.abs(v));
    if (!mx) mx = 1;
    const n = vals.length, bw = w / n, mid = h / 2;
    g.fillStyle = "rgba(237,228,208,.12)";
    g.fillRect(0, Math.round(mid), w, 1);
    for (let i = 0; i < n; i++) {
      const v = vals[i] / mx, bh = Math.abs(v) * (mid - 1);
      g.fillStyle = rgba(v >= 0 ? AMBER : LICHEN, 0.35 + 0.65 * Math.abs(v));
      g.fillRect(i * bw + bw * 0.15, v >= 0 ? mid - bh : mid, Math.max(1, bw * 0.7), Math.max(1, bh));
    }
  }

  function drawDots(c, vals, scale) {
    const { g, w, h } = prep(c);
    if (!vals) return;
    const n = vals.length;
    let rows = Math.max(1, Math.round(Math.sqrt(n * h / w)));
    let cols = Math.ceil(n / rows);
    const cw = w / cols, ch = h / rows, r0 = Math.min(cw, ch) * 0.5;
    for (let i = 0; i < n; i++) {
      const x = (i % cols + 0.5) * cw, y = (Math.floor(i / cols) + 0.5) * ch;
      const v = vals[i] / (scale || 1), a = Math.min(1, Math.abs(v));
      g.fillStyle = "rgba(237,228,208,.10)";
      g.beginPath(); g.arc(x, y, r0 * 0.28, 0, 6.2832); g.fill();
      if (a > 0.04) {
        g.fillStyle = rgba(v >= 0 ? AMBER : LICHEN, 0.25 + 0.75 * a);
        g.beginPath(); g.arc(x, y, r0 * (0.3 + 0.62 * Math.pow(a, 0.6)), 0, 6.2832); g.fill();
      }
    }
    c._grid = { rows, cols, n };
  }

  function drawHead(c, att, on) {
    const { g, w, h } = prep(c);
    if (!att) return;
    const n = att.length, bins = Math.max(1, Math.min(n, Math.floor(w / 2)));
    const bw = w / bins;
    for (let b = 0; b < bins; b++) {
      const a0 = Math.floor(b * n / bins), a1 = Math.max(a0 + 1, Math.floor((b + 1) * n / bins));
      let v = 0;
      for (let t = a0; t < a1; t++) v = Math.max(v, att[t]);
      if (v < 0.01) continue;
      const bh = Math.max(1, Math.sqrt(v) * (h - 2));
      g.fillStyle = rgba(AMBER, (on ? 0.5 : 0.35) + 0.6 * Math.sqrt(v));
      g.fillRect(b * bw, h - 1 - bh, Math.max(1, bw - 0.5), bh);
    }
  }

  function newRecord(forced, base, keep) {
    const map = {};
    for (const f of forced) map[f.pos] = f.tok;
    const rec = { forced, steps: base ? base.steps.slice(0, keep) : [], done: false, cursor: 0, scale: base ? base.scale.slice() : new Array(M.layers).fill(0), job: null, waiters: [] };
    const run = X.makeRun(M, S.n, S.who, S.wild, { capture: true, forced: map });
    const k = rec.steps.length;
    function* gen() {
      if (k) {
        run.capture = false;
        for (let i = 0; i < k; i++) {
          const o = run.next();
          if (!o || o.tok !== rec.steps[i].tok) throw new Error("The replay didn't match the story.");
          if ((i & 31) === 31) yield null;
        }
        run.capture = true;
      }
      let out;
      while ((out = X.nextOf(run))) yield out;
    }
    rec.job = X.Sched.run(gen(), {
      onYield(o) {
        if (!o) return;
        rec.steps.push(o);
        for (let l = 0; l < M.layers; l++) {
          const v = o.info.layers[l].neurons, a = Array.from(v, Math.abs).sort((p, q) => p - q);
          const p98 = a[Math.floor(a.length * 0.98)] || 0;
          if (p98 > rec.scale[l]) rec.scale[l] = p98;
        }
        if (rec === cur()) invalidate();
      },
      onDone() {
        rec.done = true;
        const w = rec.waiters.splice(0);
        for (const f of w) { try { f(rec); } catch (e) { console.error(e); } }
        if (rec === cur()) invalidate(true);
      },
      onError(e) { fail("tiny stumbled while writing.", String(e && e.message || e)); },
    });
    return rec;
  }

  const plain = new Map();
  function plainRun(model, ablate) {
    const key = model.label + "|" + S.n + "|" + S.who + "|" + S.wild + "|" + JSON.stringify(ablate || {});
    let e = plain.get(key);
    if (e) return e;
    e = { toks: [], done: false, key };
    plain.set(key, e);
    const run = new Tiny.Run(model, S.n, Math.min(S.who, model.prompts.length - 1), S.wild, { ablate: ablate || {} });
    e.plen = 1 + model.prompts[run.who].toks.length;
    function* gen() { let o; while ((o = run.next())) yield o; }
    e.job = X.Sched.run(gen(), {
      onYield(o) { e.toks.push(o.tok); if ((e.toks.length & 7) === 0) invalidate(); },
      onDone() { e.done = true; invalidate(); },
      onError(err) { console.error(err); e.done = true; },
    });
    return e;
  }
  function clearPlain() { for (const e of plain.values()) if (e.job) e.job.cancel(); plain.clear(); }

  function setParams(n, who, wild, opts) {
    n = Math.max(0, Math.min(4294967295, Math.floor(Number(n) || 0)));
    who = who | 0;
    if (who < 0 || who >= M.prompts.length) who = 0;
    wild = Math.max(0, Math.min(WILDS - 1, wild | 0));
    S.n = n; S.who = who; S.wild = wild;
    for (const r of stack) if (r.job) r.job.cancel();
    clearPlain();
    clearMeasures();
    const rec = newRecord([], null, 0);
    rec.cursor = Math.max(0, M.prompts[who].toks.length);
    stack = [rec];
    S.wideCursor = Infinity;
    S.det = null;
    setPlaying(false);
    syncHeader();
    writeHash();
    if (opts && opts.play) {
      if (S.mode === "think") { rec.cursor = 0; setPlaying(true); }
      else if (S.mode === "learn" || S.mode === "break") { S.wideCursor = 0; setPlaying(true); }
    }
    if (S.mode === "stops" && STOPS.length && !(opts && opts.noMount)) mountStop(S.stop);
    invalidate(true);
  }

  function branchAt(i, tok) {
    const rec = cur(), st = rec.steps[i];
    if (!st || !st.sampled || st.tok === tok) return false;
    const forced = rec.forced.filter(f => f.pos < st.pos).concat([{ pos: st.pos, tok, was: st.tok, index: i }]);
    let base = rec;
    const nr = newRecord(forced, base, i);
    nr.cursor = i;
    stack.push(nr);
    setPlaying(false);
    invalidate(true);
    return true;
  }
  function unbranch(all) {
    if (stack.length < 2) return;
    const drop = all ? stack.splice(1) : [stack.pop()];
    for (const r of drop) if (r.job) r.job.cancel();
    invalidate(true);
  }

  function effCursor(rec) { return Math.min(rec.cursor, rec.steps.length - 1); }
  function setCursor(i) {
    const rec = cur();
    if (!rec) return false;
    const max = rec.done ? rec.steps.length - 1 : Math.max(rec.steps.length - 1, i);
    const v = Math.max(0, Math.min(max, i));
    const changed = v !== rec.cursor;
    rec.cursor = v;
    invalidate();
    return changed;
  }
  function wideLen() {
    let n = 0;
    if (S.mode === "learn") for (const m of B.models) { const e = plainRun(m); n = Math.max(n, e.toks.length); }
    else if (S.mode === "break") { n = Math.max(plainRun(M).toks.length, plainRun(M, ablation()).toks.length); }
    return n;
  }
  function wideShortest() {
    if (S.mode === "learn") return Math.min(...B.models.map(m => plainRun(m).toks.length));
    return plainRun(M).toks.length;
  }
  function wideDone() {
    if (S.mode === "learn") return B.models.every(m => plainRun(m).done);
    return plainRun(M).done && plainRun(M, ablation()).done;
  }
  function stepBy(d) {
    if (S.mode === "learn" || S.mode === "break") {
      const n = wideLen();
      let c = S.wideCursor === Infinity ? n - 1 : S.wideCursor;
      const nc = Math.max(0, Math.min(n - 1, c + d));
      S.wideCursor = nc;
      invalidate();
      return nc !== c;
    }
    return setCursor(effCursor(cur()) + d);
  }
  function atEnd() {
    if (S.mode === "learn" || S.mode === "break") return wideDone() && (S.wideCursor === Infinity || S.wideCursor >= wideLen() - 1);
    const r = cur();
    return r.done && r.cursor >= r.steps.length - 1;
  }
  function goStart() {
    if (S.mode === "learn" || S.mode === "break") { S.wideCursor = 0; invalidate(); return; }
    setCursor(0);
  }
  function goEnd() {
    if (S.mode === "learn" || S.mode === "break") { S.wideCursor = Infinity; invalidate(); return; }
    setCursor(cur().done ? cur().steps.length - 1 : 1e9);
  }

  let playTimer = 0;
  function setPlaying(p) {
    S.playing = !!p;
    app.classList.toggle("playing", S.playing);
    const b = $("tPlay");
    if (b) b.setAttribute("aria-label", S.playing ? "Pause" : "Play");
    clearTimeout(playTimer);
    if (S.playing) playTimer = setTimeout(tick, 120);
  }
  function togglePlay() {
    if (!S.playing && atEnd()) {
      if (S.mode === "learn" || S.mode === "break") S.wideCursor = 0;
      else setCursor(0);
    } else if (!S.playing && (S.mode === "learn" || S.mode === "break") && S.wideCursor === Infinity) S.wideCursor = 0;
    setPlaying(!S.playing);
  }
  function tick() {
    if (!S.playing) return;
    if (atEnd()) {
      setPlaying(false);
      if (WALL) { clearTimeout(wallTimer); wallTimer = setTimeout(wallNext, WALL_REST); }
      return;
    }
    stepBy(1);
    playTimer = setTimeout(tick, WALL ? WALL_MS : SPEEDS[S.speed].ms);
  }
  function wallNext() {
    const who = Math.floor(Math.random() * M.prompts.length);
    setParams(1 + Math.floor(Math.random() * 9999), who, Math.min(2, WILDS - 1), { play: true });
  }

  let domRec = null, spans = [], startEl = null, shown = -1, curSpan = null, lit = [], detLit = [];
  function rebuildStory(rec) {
    storyEl.textContent = "";
    spans = []; lit = []; detLit = []; curSpan = null; shown = -1;
    startEl = document.createElement("span");
    startEl.className = "start";
    startEl.title = "The start mark";
    storyEl.appendChild(startEl);
    domRec = rec;
    appendSpans(rec);
  }
  function forcedAt(rec, pos) { for (const f of rec.forced) if (f.pos === pos) return f; return null; }
  function appendSpans(rec) {
    if (spans.length >= rec.steps.length) return;
    const frag = document.createDocumentFragment();
    for (let i = spans.length; i < rec.steps.length; i++) {
      const st = rec.steps[i];
      const s = document.createElement("span");
      s.className = "pc hid";
      s.dataset.i = i;
      const b = document.createElement("b");
      if (st.tok === 0) { s.classList.add("end"); b.textContent = "the end"; s.appendChild(b); }
      else if (st.text === "\n") { s.classList.add("nl"); s.appendChild(b); }
      else {
        const t = st.text, lead = t[0] === " ";
        if (lead) s.appendChild(document.createTextNode(" "));
        b.textContent = lead ? t.slice(1) : t;
        s.appendChild(b);
      }
      if (!st.sampled) s.classList.add("given");
      if (forcedAt(rec, st.pos)) s.classList.add("forced");
      spans.push(s);
      frag.appendChild(s);
    }
    storyEl.appendChild(frag);
  }
  function showUpTo(c) {
    if (c > shown) for (let i = shown + 1; i <= c && i < spans.length; i++) spans[i].classList.remove("hid");
    else for (let i = c + 1; i <= shown && i < spans.length; i++) spans[i].classList.add("hid");
    shown = Math.min(c, spans.length - 1);
  }

  function attWeights(st) {
    const L = st.info.layers, n = st.info.pos + 1, out = new Float32Array(n);
    let c = 0;
    for (let l = 0; l < L.length; l++) {
      if (S.layer >= 0 && l !== S.layer) continue;
      for (let h = 0; h < L[l].heads.length; h++) {
        if (S.layer >= 0 && S.head >= 0 && h !== S.head) continue;
        const a = L[l].heads[h];
        for (let t = 0; t < n; t++) out[t] += a[t];
        c++;
      }
    }
    if (c) for (let t = 0; t < n; t++) out[t] /= c;
    return out;
  }
  function boxOf(el, ir, fs) {
    if (!el) return null;
    if (el === startEl) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - ir.left, top: r.top - ir.top - fs * 0.25, bottom: r.bottom - ir.top + fs * 0.25 }; }
    if (el.classList.contains("nl")) { const r = el.getBoundingClientRect(); return { x: r.left - ir.left + fs * 0.3, top: r.top - ir.top, bottom: r.top - ir.top + fs * 0.6, nl: true }; }
    const b = el.querySelector("b") || el;
    const rs = b.getClientRects();
    const r = rs.length ? rs[0] : b.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return null;
    return { x: r.left + r.width / 2 - ir.left, top: r.top - ir.top, bottom: r.bottom - ir.top };
  }
  function trace(sx, sy, yh, tx, ty, rad) {
    const dx = Math.abs(tx - sx);
    if (dx < 1.5) return `M${sx.toFixed(1)},${sy.toFixed(1)} L${tx.toFixed(1)},${ty.toFixed(1)}`;
    const dir = tx > sx ? 1 : -1;
    const r1 = Math.min(rad, dx / 2, Math.abs(sy - yh)), r2 = Math.min(rad, dx / 2, Math.abs(ty - yh));
    const v1 = sy > yh ? 1 : -1, v2 = ty > yh ? 1 : -1;
    const f = v => v.toFixed(1);
    return `M${f(sx)},${f(sy)} L${f(sx)},${f(yh + v1 * r1)} Q${f(sx)},${f(yh)} ${f(sx + dir * r1)},${f(yh)} L${f(tx - dir * r2)},${f(yh)} Q${f(tx)},${f(yh)} ${f(tx)},${f(yh + v2 * r2)} L${f(tx)},${f(ty)}`;
  }
  function clearLit() {
    for (const e of lit) e.style.removeProperty("--a");
    lit = [];
  }
  function clearDet() {
    for (const e of detLit) { e.style.removeProperty("--d"); e.classList.remove("det", "pos", "neg"); }
    detLit = [];
  }
  function drawArcs(rec, c) {
    clearLit();
    arcLines.textContent = "";
    arcGlow.textContent = "";
    const st = rec.steps[c];
    if (!st || !st.info || S.overlay !== "arcs") return;
    const w = attWeights(st);
    let wmax = 0;
    for (let t = 0; t < w.length; t++) if (w[t] > wmax) wmax = w[t];
    if (!wmax) return;
    const peak = wmax * w.length, span = Math.min(w.length, 40);
    const focus = w.length > 2 ? Math.max(0.3, Math.min(1, Math.log(peak) / Math.log(span))) : 1;
    for (let t = 0; t < w.length; t++) w[t] /= wmax;
    const items = [];
    for (let t = 0; t < w.length; t++) if (w[t] >= 0.22) items.push(t);
    items.sort((a, b) => w[b] - w[a]);
    if (items.length > 14) items.length = 14;
    const ir = innerEl.getBoundingClientRect();
    arcsSvg.setAttribute("viewBox", `0 0 ${Math.max(1, ir.width)} ${Math.max(1, ir.height)}`);
    arcsSvg.setAttribute("width", ir.width);
    arcsSvg.setAttribute("height", ir.height);
    const cs = getComputedStyle(storyEl);
    const fs = parseFloat(cs.fontSize) || 24, lh = parseFloat(cs.lineHeight) || fs * 1.7;
    const src = boxOf(spans[c], ir, fs);
    if (!src) return;
    const gapHalf = Math.max(fs * 0.12, (lh - (src.bottom - src.top)) / 2);
    const rad = fs * 0.32;
    const sx = src.x, sy = src.top;
    let lines = "", glows = "";
    for (let k = items.length - 1; k >= 0; k--) {
      const t = items[k], v = w[t];
      const el = t === 0 ? startEl : spans[t - 1];
      const dst = boxOf(el, ir, fs);
      if (!dst) continue;
      const sv = v * v;
      let d;
      if (dst.top > sy - fs * 0.6) d = trace(sx, sy, sy - gapHalf, dst.x, dst.top, rad);
      else d = trace(sx, sy, dst.bottom + gapHalf, dst.x, dst.bottom, rad);
      const sw = fs * (0.025 + 0.11 * sv * (0.45 + 0.55 * focus));
      lines += `<path d="${d}" stroke-width="${sw.toFixed(2)}" stroke-opacity="${((0.2 + 0.8 * sv) * focus).toFixed(3)}"/>`;
      if (k < 5 && v > 0.45 && focus > 0.5) glows += `<path d="${d}" stroke-width="${(sw * 3).toFixed(2)}" stroke-opacity="${(0.22 * sv * focus).toFixed(3)}"/>`;
      const target = t === 0 ? startEl : (el.querySelector("b") || el);
      target.style.setProperty("--a", (0.42 * sv * focus).toFixed(3));
      lit.push(target);
    }
    arcLines.innerHTML = lines + `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${(fs * 0.08).toFixed(2)}" fill="#fff6e2"/>`;
    arcGlow.innerHTML = glows;
  }
  function drawDet(rec, c) {
    clearDet();
    if (S.overlay !== "det" || !S.det) return;
    const { l, j } = S.det;
    let mx = 0;
    const vals = [];
    for (let s2 = 0; s2 <= c && s2 < rec.steps.length; s2++) {
      const v = rec.steps[s2].info.layers[l].neurons[j];
      vals.push(v);
      mx = Math.max(mx, Math.abs(v));
    }
    if (!mx) return;
    for (let s2 = 0; s2 < vals.length; s2++) {
      const a = Math.abs(vals[s2]) / mx;
      if (a < 0.15) continue;
      const el = s2 === 0 ? startEl : spans[s2 - 1];
      if (!el) continue;
      const target = s2 === 0 ? el : (el.querySelector("b") || el);
      target.classList.add("det", vals[s2] < 0 ? "neg" : "pos");
      target.style.setProperty("--d", (0.08 + 0.5 * a).toFixed(3));
      detLit.push(target);
    }
  }
  function keepInView(el, smooth) {
    if (!el) return;
    const ar = areaEl.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!ar.height) return;
    if (r.bottom > ar.bottom - ar.height * 0.2 || r.top < ar.top + ar.height * 0.12) {
      const target = areaEl.scrollTop + (r.top - ar.top) - ar.height * 0.5;
      areaEl.scrollTo({ top: Math.max(0, target), behavior: smooth && !reduced() ? "smooth" : "auto" });
    }
  }
  const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let bandEls = [], choiceEls = [];
  function buildSide() {
    const bands = $("bands");
    bands.textContent = "";
    bandEls = [];
    const H = M.heads;
    bands.style.setProperty("--L", M.layers);
    for (let l = 0; l < M.layers; l++) {
      const b = document.createElement("div");
      b.className = "band";
      b.style.setProperty("--tone", lerpTone(l, M.layers));
      const ln = document.createElement("button");
      ln.type = "button";
      ln.className = "lname";
      ln.textContent = "Layer " + (l + 1);
      ln.setAttribute("aria-label", "Draw only layer " + (l + 1) + "'s lines on the story");
      ln.title = "Draw only this layer's lines";
      ln.addEventListener("click", () => selectLayer(l));
      const hs = document.createElement("div");
      hs.className = "heads";
      hs.style.gridTemplateColumns = `repeat(${H > 4 ? Math.ceil(H / 2) : H}, minmax(0, 1fr))`;
      const heads = [];
      for (let h = 0; h < H; h++) {
        const hb = document.createElement("button");
        hb.type = "button";
        hb.className = "head";
        hb.setAttribute("aria-label", `Draw only head ${h + 1} of layer ${l + 1}'s lines`);
        hb.title = `Head ${h + 1}: tap to draw only its lines`;
        const cv = document.createElement("canvas");
        const hn = document.createElement("span");
        hn.className = "hn";
        hn.textContent = String(h + 1);
        hb.append(cv, hn);
        hb.addEventListener("click", () => selectHead(l, h));
        hs.appendChild(hb);
        heads.push(hb);
      }
      const nc = document.createElement("canvas");
      nc.className = "neur";
      const g = document.createElement("div");
      g.className = "guess";
      b.append(ln, hs, nc, g);
      bands.appendChild(b);
      bandEls.push({ b, ln, heads, nc, g });
    }
    const ch = $("choices");
    ch.textContent = "";
    choiceEls = [];
    for (let k = 0; k < 6; k++) {
      const r = document.createElement("button");
      r.type = "button";
      r.className = "choice";
      r.innerHTML = '<span class="cc"></span><span class="bar"><i></i></span><span class="p"></span><span class="tag"></span>';
      r.addEventListener("click", () => {
        const t = +r.dataset.tok, rec = cur(), c = effCursor(rec);
        if (r.dataset.tok === undefined || r.dataset.tok === "") return;
        branchAt(c, t);
      });
      ch.appendChild(r);
      choiceEls.push(r);
    }
    const note = document.createElement("p");
    note.className = "choices-note";
    note.id = "choicesNote";
    ch.appendChild(note);
  }
  function selectLayer(l) {
    if (S.layer === l && S.head < 0) S.layer = -1;
    else { S.layer = l; S.head = -1; }
    S.overlay = S.mode === "stops" && STOPS[S.stop].overlay === "det" ? "det" : "arcs";
    invalidate();
  }
  function selectHead(l, h) {
    if (S.layer === l && S.head === h) S.head = -1;
    else { S.layer = l; S.head = h; }
    invalidate();
  }

  function updateSide(rec, c) {
    const st = rec.steps[c];
    if (!st || !st.info) return;
    const info = st.info;
    $("inPiece").innerHTML = chip(info.tok);
    drawStrip($("inStrip"), info.embed);
    const contrib = info.layers.map(L => {
      let a = 0, f = 0, r = 0;
      for (let i = 0; i < M.dim; i++) { a += L.attOut[i] * L.attOut[i]; f += L.ffOut[i] * L.ffOut[i]; r += L.resid[i] * L.resid[i]; }
      return (Math.sqrt(a) + Math.sqrt(f)) / (Math.sqrt(r) || 1);
    });
    const cmax = Math.max(...contrib) || 1;
    for (let l = 0; l < M.layers; l++) {
      const E = bandEls[l], L = info.layers[l];
      E.b.style.setProperty("--glow", (contrib[l] / cmax).toFixed(3));
      E.b.classList.toggle("sel", S.layer === l);
      for (let h = 0; h < E.heads.length; h++) {
        const on = S.layer === l && S.head === h;
        E.heads[h].classList.toggle("sel", on);
        drawHead(E.heads[h].querySelector("canvas"), L.heads[h], on || (S.layer === l && S.head < 0));
      }
      drawDots(E.nc, L.neurons, rec.scale[l] || 1);
      const top = X.lensTop(M, L.resid, S.wild, 1)[0];
      E.g.innerHTML = chip(top.tok) + `<small>${pct(top.p)} sure</small>`;
      E.g.classList.toggle("hit", top.tok === st.tok);
    }
    const ch = st.choices.slice();
    const f = forcedAt(rec, st.pos);
    if (!ch.some(x => x.tok === st.tok)) {
      const d = X.distAt(M, st.logits, S.wild);
      ch.push({ tok: st.tok, p: d.raw[st.tok] / d.rawTot, allowed: d.e[st.tok] > 0 });
    }
    for (let k = 0; k < choiceEls.length; k++) {
      const r = choiceEls[k], x = ch[k];
      if (!x) { r.hidden = true; r.dataset.tok = ""; continue; }
      r.hidden = false;
      r.dataset.tok = x.tok;
      const picked = x.tok === st.tok;
      r.classList.toggle("picked", picked);
      r.classList.toggle("blocked", !x.allowed);
      r.querySelector(".cc").innerHTML = chip(x.tok);
      r.querySelector(".bar i").style.width = (x.p * 100).toFixed(2) + "%";
      r.querySelector(".p").textContent = pct(x.p);
      r.querySelector(".tag").textContent = picked ? (f ? "you picked" : (st.sampled ? "picked" : "given")) : (!x.allowed ? "too unlikely" : "");
      r.disabled = !st.sampled || picked;
      r.setAttribute("aria-label", `${plainText(x.tok).trim() || (x.tok === 0 ? "the end" : "new line")}, ${pct(x.p)}${picked ? ", picked" : st.sampled ? ". Choose to see where the story goes with this instead" : ""}`);
    }
    $("choicesNote").textContent = !st.sampled ? "These first words were given to it, so it didn't pick them. It still guessed, though." : (f ? "You made it pick this one. The story after it is brand new." : "Tap another piece to see where the story would go if it had picked that.");
    $("outNote").textContent = st.sampled ? `at wild ${S.wild + 1}` : "given, not picked";
  }

  function updateLooking() {
    const lk = $("looking");
    const st = cur().steps[effCursor(cur())];
    if (S.overlay === "det" && S.det) {
      lk.innerHTML = `<span>The story glows where detector ${S.det.j + 1} of layer ${S.det.l + 1} fired: <b class="pos">amber</b> one way, <b class="neg">green</b> the other.</span>`;
      return;
    }
    if (S.overlay === "none") {
      lk.innerHTML = st ? `<span>The highlighted piece is the one tiny is picking now: ${chip(st.tok)}</span>` : "";
      return;
    }
    const what = S.layer < 0 ? "all layers and heads together" : (S.head < 0 ? `layer ${S.layer + 1}, all its heads` : `layer ${S.layer + 1}, head ${S.head + 1}`);
    lk.innerHTML = `Lines show what it looked back at most: <b>${what}</b>` + (S.layer >= 0 ? ' <button class="btn quiet" type="button" id="showAll">Show all</button>' : "");
    const sa = $("showAll");
    if (sa) sa.addEventListener("click", () => { S.layer = -1; S.head = -1; invalidate(); });
  }
  function updateBranch() {
    const br = $("branch"), rec = cur();
    if (stack.length < 2) { br.hidden = true; return; }
    const f = rec.forced[rec.forced.length - 1];
    br.hidden = false;
    br.innerHTML = `<span>What if it had picked ${chip(f.tok)} instead of ${chip(f.was)} at piece ${f.index + 1}?</span>` +
      (stack.length > 2 ? '<button class="btn quiet" type="button" id="brUp">Undo the last change</button>' : "") +
      '<button class="btn" type="button" id="brBack">Back to the real story</button>';
    $("brBack").addEventListener("click", () => { unbranch(true); areaEl.focus({ preventScroll: true }); });
    const up = $("brUp");
    if (up) up.addEventListener("click", () => unbranch(false));
  }
  function updateLegend() {
    const parts = [];
    if (S.who > 0) parts.push("<i>Slanted words</i> were given to it to start the story.");
    parts.push("The diamond is the start mark. Tap any word to go back to the moment it picked it.");
    if (S.mode === "think" && !S.playing && cur().cursor <= M.prompts[S.who].toks.length) parts.push(FROM === "app" ? "Press ▶ to watch it write." : "Press ▶ (or Enter) to watch it write.");
    $("legend").innerHTML = parts.join(" ");
  }

  function updateTransport() {
    const sc = $("scrub"), cnt = $("count");
    if (S.mode === "learn" || S.mode === "break") {
      const n = wideLen(), c = S.wideCursor === Infinity ? n - 1 : Math.min(S.wideCursor, n - 1);
      sc.max = Math.max(0, n - 1);
      sc.value = Math.max(0, c);
      cnt.textContent = !n ? "writing…" : (S.wideCursor === Infinity ? (wideDone() ? "whole stories shown" : "writing…") : `up to piece ${c + 1}`);
    } else {
      const rec = cur(), c = effCursor(rec), n = rec.steps.length;
      sc.max = Math.max(0, n - 1);
      sc.value = Math.max(0, c);
      cnt.textContent = n ? `piece ${c + 1} of ${n}${rec.done ? "" : "…"}` : "writing…";
    }
    $("speed").textContent = "Speed: " + SPEEDS[S.speed].name;
    $("tPlay").setAttribute("aria-label", S.playing ? "Pause" : "Play");
  }

  let learnBuilt = null;
  function renderLearn() {
    const rows = $("learnRows");
    const key = S.n + "|" + S.who + "|" + S.wild;
    if (learnBuilt !== key) {
      rows.textContent = "";
      B.models.forEach((m, k) => {
        const r = document.createElement("button");
        r.type = "button";
        r.className = "lrow";
        r.innerHTML = `<span class="lmeta"><b>${esc(copyName(m))}</b><small>${stepsText(m, true)}</small><span class="lbar"><i data-w="${(copyFrac(m) * 100).toFixed(1)}"></i></span></span><span class="ltext"></span>`;
        r.addEventListener("click", () => { S.learnOpen = S.learnOpen === k ? -1 : k; invalidate(); });
        rows.appendChild(r);
      });
      learnBuilt = key;
    }
    const nn = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"][B.models.length] || B.models.length;
    $("learnIntro").innerHTML = `Story No. ${S.n}, written by tiny at ${nn} moments while it was learning. Same number, same dice, different weights. <i>Slanted words</i> were given to it; the rest it wrote. Choose a row to read all of it.`;
    const rowsEls = rows.children;
    B.models.forEach((m, k) => {
      const e = plainRun(m);
      const n = S.wideCursor === Infinity ? e.toks.length : Math.min(e.toks.length, S.wideCursor + 1);
      let g = "", s = "";
      const given = Math.max(0, (e.plen || 1) - 1);
      for (let i = 0; i < n; i++) {
        const tx = e.toks[i] >= 2 && m.pieces[e.toks[i]] !== undefined ? m.pieces[e.toks[i]] : "";
        if (i < given) g += tx; else s += tx;
      }
      const t = rowsEls[k].querySelector(".ltext");
      const html = (g || s) ? `<span class="ghost">${esc(g)}</span>${esc(s)}` : (e.done ? "(nothing)" : "…");
      if (t._h !== html) { t.innerHTML = html; t._h = html; }
      rowsEls[k].setAttribute("aria-expanded", S.learnOpen === k ? "true" : "false");
    });
  }

  const BK_KINDS = [
    { id: "attn", name: "Attention" }, { id: "ffn", name: "Detectors" }, { id: "head", name: "One head" }, { id: "rope", name: "Word order" },
  ];
  function ablationOf(k) {
    if (k.kind === "attn") return { ["attn" + k.layer]: true };
    if (k.kind === "ffn") return { ["ffn" + k.layer]: true };
    if (k.kind === "head") return { heads: { [k.layer * M.heads + k.head]: true } };
    return { rope: true };
  }
  function ablation() { return ablationOf(S.bk); }

  const measures = new Map();
  function measure(ablate) {
    const ref = plainRun(M);
    if (!ref.done) return null;
    const key = S.n + "|" + S.who + "|" + S.wild + "|" + JSON.stringify(ablate);
    let e = measures.get(key);
    if (e) return e;
    e = { tops: [], ps: [], done: false };
    measures.set(key, e);
    const forced = {};
    ref.toks.forEach((t, i) => { forced[i + 1] = t; });
    const run = new Tiny.Run(M, S.n, S.who, S.wild, { ablate, forced });
    run.step = function (tok) { const l = Tiny.Run.prototype.step.call(this, tok); this._l = l; return l; };
    function* gen() {
      let o;
      while ((o = run.next())) {
        const d = run.dist(run._l);
        let top = 0;
        for (let t = 1; t < M.vocab; t++) if (d.raw[t] > d.raw[top]) top = t;
        e.tops.push(top);
        e.ps.push(d.raw[o.tok] / d.rawTot);
        yield 0;
      }
    }
    e.job = X.Sched.run(gen(), { onDone() { e.done = true; invalidate(); }, onError(err) { console.error(err); e.done = true; } });
    return e;
  }
  function compare(ablate) {
    const a = measure({}), b = measure(ablate);
    if (!a || !b || !a.done || !b.done || !a.tops.length) return null;
    const n = Math.min(a.tops.length, b.tops.length);
    let same = 0, pa = 0, pb = 0;
    for (let i = 0; i < n; i++) { if (a.tops[i] === b.tops[i]) same++; pa += a.ps[i]; pb += b.ps[i]; }
    return { same: same / n, pa: pa / n, pb: pb / n, n };
  }
  function verdict(c) {
    const ch = 1 - c.same;
    if (ch < 0.03) return "barely matters";
    if (ch < 0.1) return "matters a little";
    if (ch < 0.25) return "matters quite a lot";
    return "matters a lot";
  }
  function clearMeasures() { for (const e of measures.values()) if (e.job) e.job.cancel(); measures.clear(); }

  function segButtons(box, label, items, isOn, onPick, extra) {
    if (!box._btns || box._btns.length !== items.length) {
      box.textContent = "";
      if (label) { const s2 = document.createElement("span"); s2.className = "seg-label"; s2.textContent = label; box.appendChild(s2); }
      box._btns = items.map((it, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "radio");
        b.textContent = it.name;
        b.addEventListener("click", () => onPick(it, i));
        return box.appendChild(b);
      });
    }
    items.forEach((it, i) => {
      box._btns[i].setAttribute("aria-checked", isOn(it, i) ? "true" : "false");
      if (extra) extra(box._btns[i], it, i);
    });
  }
  function buildBreakControls() {
    const ae = document.activeElement;
    const fo = ae && ae.closest && ae.closest(".seg") ? [ae.parentNode.id, Array.prototype.indexOf.call(ae.parentNode.children, ae)] : null;
    const pick = f => { f(); S.wideCursor = Infinity; setPlaying(false); invalidate(true); };
    segButtons($("bkPart"), "Switch off", BK_KINDS, it => it.id === S.bk.kind, it => pick(() => { S.bk.kind = it.id; }));
    const lb = $("bkLayer"), hb = $("bkHead");
    if (S.bk.kind === "rope") { lb.hidden = true; hb.hidden = true; }
    else {
      lb.hidden = false;
      segButtons(lb, "in layer", Array.from({ length: M.layers }, (_, i) => ({ name: String(i + 1) })), (it, i) => i === S.bk.layer, (it, i) => pick(() => { S.bk.layer = i; }));
      hb.hidden = S.bk.kind !== "head";
      if (!hb.hidden) {
        segButtons(hb, "head", Array.from({ length: M.heads }, (_, i) => ({ name: String(i + 1) })), (it, i) => i === S.bk.head, (it, i) => pick(() => { S.bk.head = i; }), (b, it, i) => {
          const c = compare(ablationOf({ kind: "head", layer: S.bk.layer, head: i }));
          const v = b.querySelector("small") || b.appendChild(document.createElement("small"));
          v.className = "imp-v";
          v.textContent = c ? Math.round((1 - c.same) * 100) + "%" : "…";
          b.title = c ? `Head ${i + 1}: its favourite next piece changed at ${Math.round((1 - c.same) * 100)}% of the pieces` : "";
        });
        if (!hb.querySelector(".imp-key")) {
          const note = document.createElement("span");
          note.className = "seg-label imp-key";
          note.textContent = "Under each head: how often its favourite next piece changes when that head is off";
          hb.appendChild(note);
        }
      }
    }
    if (fo) { const box = $(fo[0]); if (box && box.children[fo[1]]) box.children[fo[1]].focus({ preventScroll: true }); }
  }
  function breakTitle() {
    const k = S.bk;
    if (k.kind === "attn") return `Attention in layer ${k.layer + 1} switched off`;
    if (k.kind === "ffn") return `Detectors in layer ${k.layer + 1} switched off`;
    if (k.kind === "head") return `Head ${k.head + 1} of layer ${k.layer + 1} switched off`;
    return "Word order taken away";
  }
  function breakExplain() {
    const k = S.bk;
    if (k.kind === "attn") return `Attention is how a layer looks back at earlier pieces (stop 6). With it off in layer ${k.layer + 1}, that layer can't gather anything from the past, and every layer after it misses what it would have found.`;
    if (k.kind === "ffn") return `The detectors (stop 7) hold a lot of what tiny knows about which words go together. This switches off all ${M.hidden} of them in layer ${k.layer + 1}.`;
    if (k.kind === "head") return `A head is one of the ${M.heads} ways a layer looks back (stop 6). Some heads matter a lot and some barely at all; the numbers under the heads show which, for this story.`;
    return "Normally each piece's place in the story is mixed into what attention compares (stop 6), so a head can tell \"just before\" from \"long ago\". Take that away and the past becomes a jumble of pieces with no order.";
  }
  function renderBreak() {
    buildBreakControls();
    $("bkTitle").textContent = breakTitle();
    $("bkExplain").textContent = breakExplain();
    const A = plainRun(M), Bk = plainRun(M, ablation());
    const lim = S.wideCursor === Infinity ? Infinity : S.wideCursor + 1;
    let first = -1;
    const n = Math.min(A.toks.length, Bk.toks.length);
    for (let i = 0; i < n; i++) if (A.toks[i] !== Bk.toks[i]) { first = i; break; }
    if (first < 0 && A.done && Bk.done && A.toks.length !== Bk.toks.length) first = n;
    const given = Math.max(0, A.plen - 1);
    const render = (e, mark) => {
      const m = Math.min(e.toks.length, lim);
      let html = "";
      for (let i = 0; i < m; i++) {
        const t = e.toks[i];
        const tx = t >= 2 ? esc(M.pieces[t]) : "";
        if (i < given) html += `<i class="gv">${tx}</i>`;
        else if (mark && first >= 0 && i >= first) html += i === first ? `<span class="first">${tx || "the end"}</span>` : `<span class="diff">${tx}</span>`;
        else html += tx;
      }
      if (!e.done && m < lim) html += ' <span class="wait">writing…</span>';
      return html;
    };
    $("bkA").innerHTML = render(A, false);
    $("bkB").innerHTML = render(Bk, true);
    const c = compare(ablation());
    const mb = $("bkMeasure");
    if (!c) mb.innerHTML = '<p class="wait">Measuring…</p>';
    else {
      mb.innerHTML = `<div class="bm"><b>${Math.round(c.same * 100)}%</b><span>of the time, its favourite next piece was still the same</span></div>
        <div class="bm"><b>${pct(c.pa)} → ${pct(c.pb)}</b><span>how likely, on average, it thought each real next piece was</span></div>
        <p class="bm-verdict">For this story, this part <b>${verdict(c)}</b>.</p>`;
    }
    let sum = "";
    if (A.done && Bk.done) {
      if (first < 0) sum = "This time the two stories came out exactly the same, piece for piece.";
      else if (first < given) sum = "It went wrong straight away, even inside the words it was given.";
      else sum = `The stories match for the first ${first} pieces, then go their own ways. From the first difference on, the broken one is in green.`;
    }
    $("bkSum").textContent = sum;
  }

  let mountToken = 0;
  const api = {
    get M() { return M; }, get TK() { return TK; }, get models() { return B.models; }, S,
    rec: cur, index: () => effCursor(cur()), step: () => { const r = cur(); return r.steps[effCursor(r)]; },
    chip, pct, esc, fmt, branch: branchAt, unbranch, play: () => setPlaying(true), jump: setCursor, stepBy, invalidate: () => invalidate(),
    select(l, h) { S.layer = l; S.head = h; invalidate(); },
    setDet(d) { S.det = d; invalidate(); },
    setOverlay(o) { S.overlay = o; invalidate(); },
    plain: plainRun, go: m => { S.returnTo = null; setMode(m); }, drawStrip, drawDots, prep, rgba, AMBER, LICHEN,
    get WILDS() { return WILDS; },
    facts: () => TF, copyName, copyFrac, stepsText, wordLike,
    givenCount: () => M.prompts[S.who].toks.length,
    whenDone(fn) {
      const r = cur(), tok = mountToken;
      const go = rr => { if (tok === mountToken && rr === cur()) fn(rr); };
      if (r.done) go(r); else r.waiters.push(go);
    },
    whenAt(i, fn) {
      const r = cur(), tok = mountToken;
      const chk = () => {
        if (tok !== mountToken || r !== cur()) return;
        if (r.steps.length > i || r.done) fn(r); else setTimeout(chk, 60);
      };
      chk();
    },
  };

  function mountStop(i) {
    mountToken++;
    S.stop = Math.max(0, Math.min(STOPS.length - 1, i | 0));
    const st = STOPS[S.stop];
    $("stopNo").textContent = S.stop + 1;
    $("stopTitle").textContent = st.title;
    $("stopText").innerHTML = st.text(api);
    S.overlay = st.overlay || "arcs";
    if (S.overlay !== "det") S.det = null;
    if (st.overlay === "none" || st.keepSel === false) { S.layer = -1; S.head = -1; }
    const poke = $("poke");
    poke.textContent = "";
    if (st.mount) st.mount(poke, api);
    $("stopScroll").scrollTop = 0;
    const dots = $("stopDots");
    for (let k = 0; k < dots.children.length; k++) {
      if (k === S.stop) dots.children[k].setAttribute("aria-current", "step");
      else dots.children[k].removeAttribute("aria-current");
    }
    $("stopPrev").disabled = S.stop === 0;
    $("stopNext").textContent = S.stop === STOPS.length - 1 ? "Start again" : "Next stop";
    $("stopBack").hidden = S.returnTo !== "think";
    store("stop", S.stop);
    writeHash();
    invalidate(true);
  }

  function setMode(m) {
    if (["think", "stops", "learn", "break"].indexOf(m) < 0) m = "think";
    const was = S.mode;
    S.mode = m;
    app.dataset.mode = m;
    document.querySelectorAll(".modes button").forEach(b => b.setAttribute("aria-selected", b.dataset.mode === m ? "true" : "false"));
    if (was !== m) setPlaying(false);
    if (m !== "stops") S.returnTo = null;
    if (m === "stops") mountStop(S.stop);
    else { S.overlay = "arcs"; S.det = null; }
    if (m === "learn" || m === "break") S.wideCursor = Infinity;
    store("mode", m);
    writeHash();
    invalidate(true);
  }

  function syncHeader() {
    $("num").value = String(S.n);
    $("num").style.width = Math.max(4.6, String(S.n).length + 0.8) + "ch";
    $("who").value = String(S.who);
    const w = $("wild");
    w.querySelectorAll(".wbtn").forEach((b, i) => b.setAttribute("aria-checked", i === S.wild ? "true" : "false"));
    $("dinoSlot").innerHTML = Dinos.svg(M.prompts[S.who].name);
    $("dinoSlot").title = M.prompts[S.who].name;
    document.title = `tiny: No. ${S.n} · ${M.prompts[S.who].name} · wild ${S.wild + 1}`;
  }
  function writeHash() {
    if (FROM) return;
    const h = `#n=${S.n}&who=${S.who}&wild=${S.wild + 1}&view=${S.mode}` + (S.mode === "stops" ? `&stop=${S.stop + 1}` : "");
    try { history.replaceState(null, "", h); } catch (e) { }
  }
  function whole(v, lo, hi, d) { return typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : d; }
  function readHash() {
    const q = {};
    (location.hash || "").replace(/^#/, "").split("&").forEach(kv => { const [k, v] = kv.split("="); if (k) try { q[k] = decodeURIComponent(v || ""); } catch (e) { } });
    return q;
  }

  let raf = 0, force = false, last = {};
  function invalidate(full) {
    if (full) force = true;
    if (!raf) raf = requestAnimationFrame(flush);
  }
  function flush() {
    raf = 0;
    const full = force;
    force = false;
    const rec = cur();
    if (!rec) return;
    try {
      if (S.mode === "think" || S.mode === "stops") {
        if (domRec !== rec) rebuildStory(rec);
        appendSpans(rec);
        const c = effCursor(rec);
        showUpTo(c);
        const sig = [rec.steps.length > c ? c : -1, S.layer, S.head, S.overlay, S.det && S.det.l, S.det && S.det.j, S.mode, S.stop, S.wild, stack.length, window.innerWidth, window.innerHeight].join("|");
        if (full || sig !== last.sig || last.rec !== rec) {
          last.sig = sig;
          last.rec = rec;
          if (curSpan) curSpan.classList.remove("cur");
          curSpan = spans[c] || null;
          if (curSpan) curSpan.classList.add("cur");
          updateLooking();
          updateBranch();
          updateLegend();
          if (c >= 0) {
            keepInView(curSpan, WALL || !S.playing);
            drawArcs(rec, c);
            drawDet(rec, c);
            if (S.mode === "think") updateSide(rec, c);
            else if (STOPS[S.stop].update) STOPS[S.stop].update(api);
          }
        } else if (S.mode === "stops" && STOPS[S.stop].live) STOPS[S.stop].update(api);
      } else if (S.mode === "learn") renderLearn();
      else if (S.mode === "break") renderBreak();
      updateTransport();
    } catch (e) {
      console.error(e);
    }
  }

  function fail(msg, detail) {
    const v = $("veil");
    v.classList.remove("gone");
    v.classList.add("err");
    $("veilText").textContent = msg;
    $("veilSmall").textContent = detail || "";
  }

  function wire() {
    document.querySelectorAll(".modes button").forEach(b => b.addEventListener("click", () => { S.returnTo = null; setMode(b.dataset.mode); }));
    const who = $("who");
    M.prompts.forEach((p, i) => {
      const o = document.createElement("option");
      o.value = String(i);
      o.textContent = p.name;
      who.appendChild(o);
    });
    who.addEventListener("change", () => setParams(S.n, +who.value, S.wild, { play: true }));
    const w = $("wild");
    for (let i = 0; i < WILDS; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "wbtn";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", "Wild " + (i + 1));
      b.textContent = String(i + 1);
      b.addEventListener("click", () => setParams(S.n, S.who, i, { play: true }));
      w.appendChild(b);
    }
    const num = $("num");
    const applyNum = () => {
      const v = num.value.replace(/[^0-9]/g, "");
      if (v === "") { num.value = String(S.n); return; }
      const n = Math.min(4294967295, parseInt(v, 10));
      if (n !== S.n) setParams(n, S.who, S.wild, { play: true });
      else num.value = String(S.n);
    };
    num.addEventListener("change", applyNum);
    num.addEventListener("keydown", e => { if (e.key === "Enter") { applyNum(); areaEl.focus({ preventScroll: true }); e.preventDefault(); } });
    num.addEventListener("input", () => { const v = num.value.replace(/[^0-9]/g, ""); if (v !== num.value) num.value = v; });
    $("newBtn").addEventListener("click", () => {
      let n;
      do { n = 1 + Math.floor(Math.random() * 9999); } while (n === S.n);
      setParams(n, S.who, S.wild, { play: true });
    });
    $("tStart").addEventListener("click", goStart);
    $("tEnd").addEventListener("click", goEnd);
    $("tBack").addEventListener("click", () => { setPlaying(false); stepBy(-1); });
    $("tFwd").addEventListener("click", () => { setPlaying(false); stepBy(1); });
    $("tPlay").addEventListener("click", togglePlay);
    $("speed").addEventListener("click", () => { S.speed = (S.speed + 1) % SPEEDS.length; store("speed", S.speed); updateTransport(); });
    $("scrub").addEventListener("input", e => {
      const v = +e.target.value;
      if (S.mode === "learn" || S.mode === "break") { S.wideCursor = v; invalidate(); }
      else setCursor(v);
    });
    storyEl.addEventListener("click", e => {
      const p = e.target.closest(".pc");
      if (!p) return;
      setPlaying(false);
      setCursor(+p.dataset.i);
    });
    document.querySelectorAll(".how").forEach(b => {
      const k = +b.dataset.stop;
      b.textContent = "stop " + k;
      b.setAttribute("aria-label", `Opens stop ${k}: ${STOPS[k - 1].title}`);
      b.title = `Opens stop ${k}: ${STOPS[k - 1].title}`;
      b.addEventListener("click", () => { S.stop = k - 1; S.returnTo = "think"; setMode("stops"); });
    });
    $("stopBack").addEventListener("click", () => { S.returnTo = null; setMode("think"); });
    const dots = $("stopDots");
    STOPS.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = String(i + 1);
      b.setAttribute("aria-label", `Stop ${i + 1}: ${s.title}`);
      b.title = s.title;
      b.addEventListener("click", e => { mountStop(i); if (e.detail > 0) areaEl.focus({ preventScroll: true }); });
      dots.appendChild(b);
    });
    const byHand = e => { if (e.detail > 0) areaEl.focus({ preventScroll: true }); };
    $("stopPrev").addEventListener("click", e => { mountStop(S.stop - 1); byHand(e); });
    $("stopNext").addEventListener("click", e => { mountStop(S.stop === STOPS.length - 1 ? 0 : S.stop + 1); byHand(e); });
    areaEl.addEventListener("focus", () => { try { $("storyFrame").classList.toggle("kfocus", areaEl.matches(":focus-visible")); } catch (e) { } });
    areaEl.addEventListener("blur", () => $("storyFrame").classList.remove("kfocus"));
    window.addEventListener("resize", () => invalidate(true));
    document.addEventListener("keydown", onKey);
  }

  function focusables() {
    return Array.from(document.querySelectorAll("button, input, select, [tabindex='0']")).filter(el => {
      if (el.disabled || el.hidden) return false;
      if (el.closest("[hidden]")) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && el.offsetParent !== null || el === areaEl;
    });
  }
  function spatial(dir) {
    let from = document.activeElement;
    if (!from || from === document.body) from = homeEl();
    const fr = from.getBoundingClientRect();
    const fc = { x: fr.left + fr.width / 2, y: fr.top + fr.height / 2 };
    let best = null, bs = Infinity;
    for (const el of focusables()) {
      if (el === from) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      let main, gap;
      if (dir === "down") { main = r.top - fr.bottom; if (r.top < fr.top + Math.min(fr.height, r.height) * 0.5 || main < -Math.min(fr.height, r.height) * 0.5) continue; gap = Math.max(0, r.left - fr.right, fr.left - r.right); }
      else if (dir === "up") { main = fr.top - r.bottom; if (r.bottom > fr.bottom - Math.min(fr.height, r.height) * 0.5 || main < -Math.min(fr.height, r.height) * 0.5) continue; gap = Math.max(0, r.left - fr.right, fr.left - r.right); }
      else if (dir === "right") { main = r.left - fr.right; if (r.left < fr.left + Math.min(fr.width, r.width) * 0.5 || main < -Math.min(fr.width, r.width) * 0.5) continue; gap = Math.max(0, r.top - fr.bottom, fr.top - r.bottom); }
      else { main = fr.left - r.right; if (r.right > fr.right - Math.min(fr.width, r.width) * 0.5 || main < -Math.min(fr.width, r.width) * 0.5) continue; gap = Math.max(0, r.top - fr.bottom, fr.top - r.bottom); }
      const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const off = dir === "up" || dir === "down" ? Math.abs(c.x - fc.x) : Math.abs(c.y - fc.y);
      const score = Math.max(0, main) + gap * 3 + off * 0.15;
      if (score < bs) { bs = score; best = el; }
    }
    if (best) { best.focus(); if (best.scrollIntoView) best.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    return !!best;
  }
  function entryOf() {
    const vis = el => el && !el.disabled && !el.hidden && el.offsetParent !== null;
    let list = [];
    if (S.mode === "think") list = Array.from(document.querySelectorAll("#choices .choice")).filter(b => vis(b) && !b.classList.contains("picked")).concat(Array.from(document.querySelectorAll("#bands .lname")));
    else if (S.mode === "stops") list = Array.from(document.querySelectorAll("#poke button, #poke input, #poke [tabindex='0']")).concat([$("stopScroll")]);
    else if (S.mode === "learn") list = Array.from(document.querySelectorAll("#learnRows .lrow"));
    else list = Array.from(document.querySelectorAll("#bkPart button"));
    return list.find(vis) || null;
  }
  function scrollPane(t, down) {
    let el = t && t.nodeType === 1 ? t : null;
    while (el && el !== document.body) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) break;
      el = el.parentElement;
    }
    if (!el || el === document.body) {
      const pane = S.mode === "learn" ? $("learnPane") : S.mode === "break" ? $("breakPane") : S.mode === "stops" ? $("stopScroll") : null;
      el = pane && pane.scrollHeight > pane.clientHeight + 2 ? pane : null;
    }
    const by = (down ? 1 : -1) * (el ? el.clientHeight : window.innerHeight) * 0.45;
    if (el) {
      const can = down ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 0;
      if (!can) return false;
      el.scrollBy({ top: by, behavior: reduced() ? "auto" : "smooth" });
      return true;
    }
    const can = down ? window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 2 : window.scrollY > 0;
    if (!can) return false;
    window.scrollBy({ top: by, behavior: reduced() ? "auto" : "smooth" });
    return true;
  }
  function homeEl() {
    if (S.mode === "learn") return $("learnPane");
    if (S.mode === "break") return $("breakPane");
    return areaEl;
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, tag = t.tagName, k = e.key;
    if (k === "MediaPlayPause" || k === "MediaPlay" || k === "MediaPause") { togglePlay(); e.preventDefault(); return; }
    if (k === "MediaTrackNext" || k === "MediaFastForward") { setPlaying(false); stepBy(1); e.preventDefault(); return; }
    if (k === "MediaTrackPrevious" || k === "MediaRewind") { setPlaying(false); stepBy(-1); e.preventDefault(); return; }
    const isText = tag === "INPUT" && t.type === "text";
    if (k === "Escape" || k === "BrowserBack" || k === "GoBack") {
      if (stack.length > 1 && (t === areaEl || t === document.body)) { unbranch(false); e.preventDefault(); return; }
      if (S.mode === "stops" && S.returnTo && (t === areaEl || t === document.body)) { $("stopBack").click(); e.preventDefault(); return; }
      const h = homeEl();
      if (h.tabIndex < 0) h.tabIndex = -1;
      h.focus({ preventScroll: true });
      e.preventDefault();
      return;
    }
    const home = t === document.body || t === areaEl || t === $("learnPane") || t === $("breakPane");
    if (isText) {
      if (k === "ArrowUp" || k === "ArrowDown") { if (spatial(k === "ArrowUp" ? "up" : "down")) e.preventDefault(); }
      else if ((k === "ArrowLeft" && t.selectionStart === 0 && t.selectionEnd === 0) || (k === "ArrowRight" && t.selectionStart === t.value.length)) { if (spatial(k === "ArrowLeft" ? "left" : "right")) e.preventDefault(); }
      return;
    }
    if (tag === "SELECT") {
      const dir = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[k];
      if (dir) { spatial(dir); e.preventDefault(); }
      else if ((k === "Enter" || k === " ") && t.showPicker) { try { t.showPicker(); e.preventDefault(); } catch (err) { } }
      return;
    }
    if (t.classList && t.classList.contains("choice") && (k === "ArrowLeft" || k === "ArrowRight")) {
      setPlaying(false);
      stepBy(k === "ArrowLeft" ? -1 : 1);
      e.preventDefault();
      return;
    }
    if (tag === "INPUT" && t.type === "range") {
      if (k === "ArrowUp" || k === "ArrowDown") { if (spatial(k === "ArrowUp" ? "up" : "down")) e.preventDefault(); }
      else if (k === " " || k === "Enter") { togglePlay(); e.preventDefault(); }
      return;
    }
    if (t.classList && t.classList.contains("scrolly") && (k === "ArrowUp" || k === "ArrowDown")) {
      if (scrollPane(t, k === "ArrowDown")) { e.preventDefault(); return; }
    }
    if (home) {
      if (k === "ArrowRight") { setPlaying(false); stepBy(1); e.preventDefault(); }
      else if (k === "ArrowLeft") { setPlaying(false); stepBy(-1); e.preventDefault(); }
      else if (k === "Enter" || k === " " || k === "Spacebar") { togglePlay(); e.preventDefault(); }
      else if (k === "Home") { goStart(); e.preventDefault(); }
      else if (k === "End") { goEnd(); e.preventDefault(); }
      else if (k === "ArrowDown") {
        const en = entryOf();
        if (en) { en.focus({ preventScroll: true }); en.scrollIntoView({ block: "nearest" }); e.preventDefault(); }
        else if (spatial("down") || scrollPane(t, true)) e.preventDefault();
      }
      else if (k === "ArrowUp") { if (spatial("up") || scrollPane(t, false)) e.preventDefault(); }
      else if (k === "n" || k === "N") { $("newBtn").click(); e.preventDefault(); }
      return;
    }
    if (k.indexOf("Arrow") === 0) {
      const dir = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[k];
      if (spatial(dir)) e.preventDefault();
      else if ((dir === "up" || dir === "down") && scrollPane(t, dir === "down")) e.preventDefault();
      else if (dir === "left" || dir === "right") { setPlaying(false); stepBy(dir === "left" ? -1 : 1); e.preventDefault(); }
    }
  }

  function decodeEmbedded() {
    const el = document.getElementById("tiny-bundle");
    if (!el) return null;
    const b64 = el.textContent.replace(/\s+/g, "");
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    el.textContent = "";
    return u8;
  }
  function getBundle() {
    let emb = null;
    try { emb = decodeEmbedded(); } catch (e) { return Promise.reject(new Error("The models built into this page are damaged.")); }
    if (emb) return Promise.resolve(emb);
    if (location.protocol === "file:") return Promise.reject(new Error("This copy of the page fetches models.bin from its server, so it can't run straight from a folder. Open tiny.html instead: it has everything inside."));
    return fetch("models.bin", { cache: "no-cache" }).then(r => {
      if (!r.ok) throw new Error(`models.bin couldn't be loaded (the server answered ${r.status}). It needs to sit in the same folder as this page.`);
      return r.arrayBuffer();
    }, () => { throw new Error("The hub couldn't be reached. Check the signal, then reload this page."); });
  }

  function start() {
    $("veilDino").innerHTML = Dinos.svg("print", "x");
    getBundle().then(buf => {
      B = X.parseBundle(buf);
      M = B.models.find(m => m.label === "done") || B.models[B.models.length - 1];
      TK = new X.Tokenizer(B.json.tokenizer, M.pieces);
      TF = trainingFacts();
      STOPS = window.TinyStops(api);
      buildSide();
      wire();
      if (FROM) app.classList.add("from-" + FROM.replace(/[^a-z]/g, ""));
      const q = WALL ? {} : readHash();
      const hadHash = !!q.n;
      S.speed = whole(recall("speed", 1), 0, SPEEDS.length - 1, 1);
      S.stop = whole(q.stop ? +q.stop - 1 : recall("stop", 0), 0, STOPS.length - 1, 0);
      const mode = WALL ? "think" : (q.view || recall("mode", "stops"));
      const n = q.n !== undefined && q.n !== "" ? +q.n : (hadHash ? 4821 : 4821);
      const who = q.who !== undefined ? +q.who : Math.min(1, M.prompts.length - 1);
      const wild = q.wild !== undefined ? +q.wild - 1 : Math.min(2, WILDS - 1);
      setParams(isFinite(n) ? n : 4821, isFinite(who) ? who : 0, isFinite(wild) ? wild : 2, { noMount: true });
      setMode(mode);
      app.setAttribute("aria-busy", "false");
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => invalidate(true));
      requestAnimationFrame(() => {
        $("veil").classList.add("gone");
        if (!WALL) homeEl().focus({ preventScroll: true });
      });
      if (WALL) wallNext();
      window.addEventListener("hashchange", () => {
        const q2 = readHash();
        const nn = q2.n !== undefined ? +q2.n : S.n, ww = q2.who !== undefined ? +q2.who : S.who, wl = q2.wild !== undefined ? +q2.wild - 1 : S.wild;
        if (nn !== S.n || ww !== S.who || wl !== S.wild) setParams(nn, ww, wl, { noMount: q2.view === "stops" && q2.view !== S.mode });
        const ns = q2.stop ? whole(+q2.stop - 1, 0, STOPS.length - 1, 0) : S.stop;
        if (q2.view && q2.view !== S.mode) { S.stop = ns; setMode(q2.view); }
        else if (ns !== S.stop && S.mode === "stops") mountStop(ns);
        else S.stop = ns;
      });
    }).catch(err => {
      console.warn(err);
      fail("tiny couldn't wake up", err && err.message ? err.message : String(err));
      if (WALL) setTimeout(() => location.reload(), WALL_RETRY);
    });
  }

  function paint(root) {
    if (!root || root.nodeType !== 1) return;
    const list = root.matches("[data-w],[data-flex],[data-left],[data-bg]") ? [root] : [];
    for (const e of root.querySelectorAll("[data-w],[data-flex],[data-left],[data-bg]")) list.push(e);
    for (const e of list) {
      const d = e.dataset;
      if (d.w !== undefined) e.style.width = d.w + "%";
      if (d.flex !== undefined) e.style.flex = d.flex + " 1 0";
      if (d.left !== undefined) e.style.left = d.left + "%";
      if (d.bg !== undefined) e.style.background = d.bg;
    }
  }
  new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) paint(n); }).observe(document.body, { childList: true, subtree: true });

  $("learnPane").tabIndex = -1;
  $("breakPane").tabIndex = -1;
  window.tinyPage = { S, api, cur, setParams, setMode, mountStop, stepBy, goEnd, branchAt, plainRun };
  start();
})();
