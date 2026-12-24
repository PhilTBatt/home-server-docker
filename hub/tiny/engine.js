(function (root) {
  const SS = 24, XQ = 10, AQ = 11, QQ = 8, LQ = 10, LOG2E_Q10 = 1477, MINP = 13107, VMAX = 32767, XMAX = 1 << 26;
  const TEMPS = [115, 141, 166, 205, 256];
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
  function expq(table, d) {
    if (d > 1048576) d = 1048576;
    const u = Math.floor(d * LOG2E_Q10 / 1024);
    const ip = Math.floor(u / 1024);
    if (ip >= 17) return 0;
    return table[Math.floor(u / 4) & 255] >> ip;
  }
  function xorshift(x) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  }
  function seed(story) {
    let s = (Math.imul(story >>> 0, 2654435761 | 0) + 0x9E3779B9) >>> 0;
    if (s === 0) s = 1;
    for (let i = 0; i < 4; i++) s = xorshift(s);
    return s;
  }

  function load(buf) {
    const u8 = new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
    if (u8.length < 32 || magic !== "TNY1") throw new Error("This isn't a tiny model.");
    const h = i => dv.getUint16(4 + 2 * i, true);
    const M = { dim: h(1), layers: h(2), heads: h(3), kvHeads: h(4), hidden: h(5), vocab: h(6), maxSeq: h(7) };
    M.size = dv.getUint32(20, true);
    if (h(0) !== 1) throw new Error("This model is version " + h(0) + "; this engine reads version 1.");
    if (M.size < 32 || M.size > u8.length) throw new Error("The model is cut short.");
    M.chk = dv.getUint32(24, true);
    let chk = 0x811C9DC5 | 0;
    for (let i = 32; i < M.size; i++) chk = Math.imul(chk ^ u8[i], 0x01000193);
    if ((chk >>> 0) !== M.chk) throw new Error("The model is damaged: its bytes don't add up to what they should.");
    M.step = dv.getUint32(28, true);
    M.hd = M.dim / M.heads;
    M.kvd = M.kvHeads * M.hd;
    let o = 32;
    M.pieces = [];
    for (let i = 0; i < M.vocab; i++) {
      const n = u8[o];
      let s = "";
      for (let j = 0; j < n; j++) s += String.fromCharCode(u8[o + 1 + j]);
      M.pieces.push(s);
      o += 1 + n;
    }
    const np = u8[o++];
    M.prompts = [];
    for (let i = 0; i < np; i++) {
      const n = u8[o++];
      let name = "";
      for (let j = 0; j < n; j++) name += String.fromCharCode(u8[o + j]);
      o += n;
      const k = u8[o++];
      const toks = [];
      for (let j = 0; j < k; j++) { toks.push(dv.getUint16(o, true)); o += 2; }
      M.prompts.push({ name, toks });
    }
    o = (o + 3) & ~3;
    M.exp2 = new Int32Array(256);
    for (let i = 0; i < 256; i++) M.exp2[i] = dv.getInt32(o + 4 * i, true);
    o += 1024;
    const h2 = M.hd / 2;
    M.cos = new Int16Array(M.maxSeq * h2);
    M.sin = new Int16Array(M.maxSeq * h2);
    for (let i = 0; i < M.maxSeq * h2; i++) M.cos[i] = dv.getInt16(o + 2 * i, true);
    o += 2 * M.maxSeq * h2;
    for (let i = 0; i < M.maxSeq * h2; i++) M.sin[i] = dv.getInt16(o + 2 * i, true);
    o += 2 * M.maxSeq * h2;
    M.gf = new Int16Array(M.dim);
    for (let i = 0; i < M.dim; i++) M.gf[i] = dv.getInt16(o + 2 * i, true);
    o += 2 * M.dim;
    o = (o + 3) & ~3;
    function mat(rows, cols) {
      const m = new Int32Array(rows);
      for (let i = 0; i < rows; i++) m[i] = dv.getInt32(o + 4 * i, true);
      o += 4 * rows;
      const q = new Int8Array(u8.buffer.slice(u8.byteOffset + o, u8.byteOffset + o + rows * cols));
      o += rows * cols;
      o = (o + 3) & ~3;
      return { m, q, rows, cols };
    }
    M.emb = mat(M.vocab, M.dim);
    M.layer = [];
    for (let l = 0; l < M.layers; l++) {
      M.layer.push({
        wq: mat(M.dim, M.dim), wk: mat(M.kvd, M.dim), wv: mat(M.kvd, M.dim), wo: mat(M.dim, M.dim),
        w1: mat(M.hidden, M.dim), w3: mat(M.hidden, M.dim), w2: mat(M.dim, M.hidden),
      });
    }
    if (o !== M.size) throw new Error("model size mismatch " + o + " " + M.size);
    return M;
  }

  function rmsnorm(x, d, out) {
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

  function matvec(w, a, acc) {
    const q = w.q, rows = w.rows, cols = w.cols;
    let k = 0;
    for (let r = 0; r < rows; r++) {
      let s = 0;
      for (let c = 0; c < cols; c++) s += q[k++] * a[c];
      acc[r] = s;
    }
    return acc;
  }

  function quant8(v, n, q, qo) {
    let mx = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(v[i]); if (a > mx) mx = a; }
    let s = 0;
    while (rsh(mx, s) > 127) s++;
    for (let i = 0; i < n; i++) q[qo + i] = clamp(rsh(v[i], s), -127, 127);
    return s;
  }

  function silu(table, z) {
    z = clamp(z, -1048576, 1048576);
    const E = expq(table, Math.abs(z));
    const den = 65536 + E;
    const sp = Math.floor((2147483648 + Math.floor(den / 2)) / den);
    const sig = z >= 0 ? sp : 32768 - sp;
    return rsh(z * sig, 15);
  }

  function Run(M, story, who, wild, opts) {
    opts = opts || {};
    this.M = M;
    this.story = story >>> 0;
    this.who = who >= 0 && who < M.prompts.length ? who : 0;
    wild = clamp(wild | 0, 0, TEMPS.length - 1);
    this.wild = wild;
    this.temp = TEMPS[wild];
    this.rng = seed(this.story);
    this.pos = 0;
    this.tok = 1;
    this.done = false;
    this.forced = opts.forced || {};
    this.ablate = opts.ablate || {};
    this.capture = !!opts.capture;
    this.kq = new Int8Array(M.layers * M.maxSeq * M.kvd);
    this.vq = new Int8Array(M.layers * M.maxSeq * M.kvd);
    this.ke = new Int8Array(M.layers * M.maxSeq);
    this.ve = new Int8Array(M.layers * M.maxSeq);
    this.tokens = [];
    this.steps = [];
  }

  Run.prototype.step = function (tok) {
    const M = this.M, D = M.dim, H = M.heads, hd = M.hd, kvd = M.kvd, hid = M.hidden;
    const rep = H / M.kvHeads, pos = this.pos, ab = this.ablate, cap = this.capture;
    const info = cap ? { pos, tok, att: [], layers: [] } : null;
    let x = new Array(D);
    const eq = M.emb.q, em = M.emb.m[tok];
    for (let i = 0; i < D; i++) x[i] = rsh(eq[tok * D + i] * em, SS - XQ);
    const a = new Array(D), acc = new Array(Math.max(D, hid));
    const q = new Array(D), k = new Array(kvd), v = new Array(kvd), o = new Array(D);
    const h1 = new Array(hid), h3 = new Array(hid), g20 = new Array(hid), gq = new Array(hid);
    const att = new Array(pos + 1);
    const noRope = !!ab.rope;
    const c0 = pos * (hd / 2);
    if (cap) info.embed = x.slice();
    for (let l = 0; l < M.layers; l++) {
      const W = M.layer[l];
      const li = cap ? { heads: [] } : null;
      rmsnorm(x, D, a);
      matvec(W.wq, a, acc);
      for (let i = 0; i < D; i++) q[i] = clamp(rsh(acc[i] * W.wq.m[i], SS + AQ - QQ), -VMAX, VMAX);
      matvec(W.wk, a, acc);
      for (let i = 0; i < kvd; i++) k[i] = clamp(rsh(acc[i] * W.wk.m[i], SS + AQ - QQ), -VMAX, VMAX);
      matvec(W.wv, a, acc);
      for (let i = 0; i < kvd; i++) v[i] = clamp(rsh(acc[i] * W.wv.m[i], SS + AQ - QQ), -VMAX, VMAX);
      for (let hh = 0; hh < H + M.kvHeads; hh++) {
        const arr = hh < H ? q : k, base = (hh < H ? hh : hh - H) * hd;
        for (let i = 0; i < hd / 2; i++) {
          const cs = noRope ? 16384 : M.cos[c0 + i], sn = noRope ? 0 : M.sin[c0 + i];
          const x0 = arr[base + 2 * i], x1 = arr[base + 2 * i + 1];
          arr[base + 2 * i] = rsh(x0 * cs - x1 * sn, 14);
          arr[base + 2 * i + 1] = rsh(x0 * sn + x1 * cs, 14);
        }
      }
      const kb = (l * M.maxSeq + pos);
      this.ke[kb] = quant8(k, kvd, this.kq, kb * kvd);
      this.ve[kb] = quant8(v, kvd, this.vq, kb * kvd);
      const lb = l * M.maxSeq;
      for (let h = 0; h < H; h++) {
        const g = Math.floor(h / rep);
        let mx = -Infinity;
        for (let t = 0; t <= pos; t++) {
          const ko = (lb + t) * kvd + g * hd;
          let s = 0;
          for (let d = 0; d < hd; d++) s += q[h * hd + d] * this.kq[ko + d];
          s = rsh(s, 6 - this.ke[lb + t]);
          att[t] = s;
          if (s > mx) mx = s;
        }
        let tot = 0;
        for (let t = 0; t <= pos; t++) { att[t] = expq(M.exp2, mx - att[t]); tot += att[t]; }
        for (let t = 0; t <= pos; t++) att[t] = Math.floor((att[t] * 16384 + Math.floor(tot / 2)) / tot);
        const off = (ab.heads && ab.heads[l * H + h]) || ab["attn" + l];
        for (let d = 0; d < hd; d++) {
          let s = 0;
          for (let t = 0; t <= pos; t++) s += att[t] * (this.vq[(lb + t) * kvd + g * hd + d] * P2[this.ve[lb + t]]);
          o[h * hd + d] = off ? 0 : clamp(rsh(s, 14), -VMAX, VMAX);
        }
        if (cap) li.heads.push(Float32Array.from(att.slice(0, pos + 1), p => p / 16384));
      }
      matvec(W.wo, o, acc);
      const attOut = cap ? new Array(D) : null;
      for (let i = 0; i < D; i++) {
        const add = rsh(acc[i] * W.wo.m[i], SS + QQ - XQ);
        if (cap) attOut[i] = add;
        x[i] = clamp(x[i] + add, -XMAX, XMAX);
      }
      rmsnorm(x, D, a);
      matvec(W.w1, a, acc);
      for (let i = 0; i < hid; i++) h1[i] = clamp(rsh(acc[i] * W.w1.m[i], SS + AQ - XQ), -1048576, 1048576);
      matvec(W.w3, a, acc);
      for (let i = 0; i < hid; i++) h3[i] = clamp(rsh(acc[i] * W.w3.m[i], SS + AQ - XQ), -1048576, 1048576);
      let gm = 0;
      for (let i = 0; i < hid; i++) {
        g20[i] = silu(M.exp2, h1[i]) * h3[i];
        const av = Math.abs(g20[i]);
        if (av > gm) gm = av;
      }
      let eg = bitlen(gm) - 14;
      if (eg < 0) eg = 0;
      for (let i = 0; i < hid; i++) gq[i] = clamp(rsh(g20[i], eg), -16383, 16383);
      matvec(W.w2, gq, acc);
      const ffOff = !!ab["ffn" + l];
      const ffOut = cap ? new Array(D) : null;
      for (let i = 0; i < D; i++) {
        const add = ffOff ? 0 : rsh(acc[i] * W.w2.m[i], SS + 20 - XQ - eg);
        if (cap) ffOut[i] = add;
        x[i] = clamp(x[i] + add, -XMAX, XMAX);
      }
      if (cap) {
        li.attOut = attOut;
        li.ffOut = ffOut;
        li.neurons = Float32Array.from(g20, z => z / 1048576);
        li.resid = x.slice();
        info.layers.push(li);
      }
    }
    rmsnorm(x, D, a);
    const a2 = new Array(D);
    for (let i = 0; i < D; i++) a2[i] = clamp(rsh(a[i] * M.gf[i], 12), -65535, 65535);
    const logits = new Int32Array(M.vocab);
    for (let t = 0; t < M.vocab; t++) {
      let s = 0;
      const b = t * D;
      for (let i = 0; i < D; i++) s += eq[b + i] * a2[i];
      logits[t] = clamp(rsh(s * M.emb.m[t], SS + AQ - LQ), -4194304, 4194304);
    }
    this.lastInfo = info;
    return logits;
  };

  Run.prototype.dist = function (logits) {
    const M = this.M, n = M.vocab, temp = this.temp;
    const z = new Array(n);
    let zmax = -Infinity;
    for (let t = 0; t < n; t++) {
      let v = logits[t] * 256;
      let av = Math.abs(v);
      av = Math.floor((av + Math.floor(temp / 2)) / temp);
      v = v < 0 ? -av : av;
      z[t] = v;
      if (v > zmax) zmax = v;
    }
    const raw = new Array(n), e = new Array(n);
    let tot = 0, rawTot = 0;
    for (let t = 0; t < n; t++) {
      const x = expq(M.exp2, zmax - z[t]);
      raw[t] = x;
      rawTot += x;
      e[t] = x >= MINP ? x : 0;
      tot += e[t];
    }
    return { e, tot, raw, rawTot };
  };

  Run.prototype.next = function () {
    const M = this.M;
    if (this.done) return null;
    if (this.pos + 1 >= M.maxSeq) { this.done = true; return null; }
    const logits = this.step(this.tok);
    const plen = 1 + M.prompts[this.who].toks.length;
    let nxt, d = null, sampled = false;
    if (this.pos + 1 < plen) {
      nxt = M.prompts[this.who].toks[this.pos];
      if (this.capture) d = this.dist(logits);
    } else {
      d = this.dist(logits);
      this.rng = xorshift(this.rng);
      const pick = this.rng % d.tot;
      let c = 0;
      nxt = M.vocab - 1;
      for (let t = 0; t < M.vocab; t++) { c += d.e[t]; if (c > pick) { nxt = t; break; } }
      sampled = true;
      if (Object.prototype.hasOwnProperty.call(this.forced, this.pos + 1)) nxt = this.forced[this.pos + 1];
    }
    const out = { tok: nxt, text: nxt >= 2 ? M.pieces[nxt] : "", pos: this.pos + 1, sampled };
    if (this.capture) {
      const order = [];
      for (let t = 0; t < M.vocab; t++) order.push(t);
      order.sort((p, q) => d.raw[q] - d.raw[p] || p - q);
      out.choices = order.slice(0, 5).map(t => ({ tok: t, text: t >= 2 ? M.pieces[t] : "(the end)", p: d.raw[t] / d.rawTot, allowed: d.e[t] > 0 }));
      out.info = this.lastInfo;
    }
    this.pos++;
    this.tok = nxt;
    this.tokens.push(nxt);
    if (nxt === 0) this.done = true;
    return out;
  };

  Run.prototype.all = function () {
    const out = [];
    let r;
    while ((r = this.next())) out.push(r);
    return out;
  };

  const api = { load, Run, seed, xorshift, TEMPS, MINP, story: (M, story, who, wild) => new Run(M, story, who, wild).all() };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Tiny = api;
})(this);
