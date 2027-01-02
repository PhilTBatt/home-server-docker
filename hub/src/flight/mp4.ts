export type Source = { size: number; slice(from: number, to: number): { arrayBuffer(): Promise<ArrayBuffer> } };
export type Sample = { at: number; size: number; seconds: number; whole: boolean };
export type Clip = { codec: string; describes: Uint8Array | null; width: number; height: number; turned: 0 | 90 | 180 | 270; filmed: number | null; samples: Sample[] };
export type ClipWhy = "odd" | "empty" | "codec";

type Box = { kind: string; from: number; to: number };

const mostHead = 64 * 1024 * 1024;
const mostSamples = 200_000;
const since1904 = 2_082_844_800;

const kindAt = (view: DataView, at: number): string => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
const bigAt = (view: DataView, at: number): number => view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4);

function boxes(view: DataView, from: number, to: number): Box[] {
  const out: Box[] = [];
  let at = from;
  while (at + 8 <= to) {
    let size = view.getUint32(at);
    let head = 8;
    if (size === 1 && at + 16 <= to) {
      size = bigAt(view, at + 8);
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head || at + size > to) break;
    out.push({ kind: kindAt(view, at + 4), from: at + head, to: at + size });
    at += size;
  }
  return out;
}

function inside(view: DataView, box: Box, ...way: string[]): Box | null {
  let now: Box | null = box;
  for (const kind of way) {
    now = now === null ? null : (boxes(view, now.from, now.to).find((one) => one.kind === kind) ?? null);
  }
  return now;
}

async function headOf(file: Source): Promise<DataView | null> {
  let at = 0;
  while (at + 8 <= file.size) {
    const view = new DataView(await file.slice(at, Math.min(file.size, at + 16)).arrayBuffer());
    let size = view.getUint32(0);
    let head = 8;
    if (size === 1 && view.byteLength >= 16) {
      size = bigAt(view, 8);
      head = 16;
    } else if (size === 0) size = file.size - at;
    if (size < head) return null;
    if (kindAt(view, 4) === "moov") return size > mostHead || at + size > file.size ? null : new DataView(await file.slice(at + head, at + size).arrayBuffer());
    at += size;
  }
  return null;
}

const hex = (value: number): string => value.toString(16).padStart(2, "0");

export function codecOf(kind: string, bytes: Uint8Array): string | null {
  if (kind === "avc1" || kind === "avc3") return bytes.length < 4 ? null : `${kind}.${hex(bytes[1])}${hex(bytes[2])}${hex(bytes[3])}`.toLowerCase();
  if (kind === "hvc1" || kind === "hev1") {
    if (bytes.length < 13) return null;
    const space = ["", "A", "B", "C"][bytes[1] >> 6];
    let flags = 0;
    for (let n = 0; n < 32; n += 1) if ((bytes[2 + (n >> 3)] >> (7 - (n & 7))) & 1) flags += 2 ** n;
    const limits = [...bytes.slice(6, 12)];
    while (limits.length > 0 && limits[limits.length - 1] === 0) limits.pop();
    return [`${kind}.${space}${bytes[1] & 31}`, flags.toString(16).toUpperCase(), `${bytes[1] & 32 ? "H" : "L"}${bytes[12]}`, ...limits.map((one) => one.toString(16).toUpperCase())].join(".");
  }
  if (kind === "av01") return bytes.length < 4 ? null : `av01.${bytes[1] >> 5}.${String(bytes[1] & 31).padStart(2, "0")}${bytes[2] >> 7 ? "H" : "M"}.${bytes[2] & 64 ? "10" : "08"}`;
  if (kind === "vp09") return bytes.length < 7 ? null : `vp09.${String(bytes[4]).padStart(2, "0")}.${String(bytes[5]).padStart(2, "0")}.${String(bytes[6] >> 4).padStart(2, "0")}`;
  return null;
}

const settings: Record<string, string> = { avc1: "avcC", avc3: "avcC", hvc1: "hvcC", hev1: "hvcC", av01: "av1C", vp09: "vpcC" };

export async function readClip(file: Source): Promise<Clip | { why: ClipWhy }> {
  try {
    const view = await headOf(file);
    if (view === null) return { why: "odd" };
    return readHead(view, file.size);
  } catch {
    return { why: "odd" };
  }
}

function capturedAt(view: DataView, all: Box): number | null {
  const meta = inside(view, all, "meta");
  if (meta === null) return null;
  const from = boxes(view, meta.from, meta.to)[0]?.kind === "hdlr" ? meta.from : meta.from + 4;
  const parts = boxes(view, from, meta.to);
  const names = parts.find((one) => one.kind === "keys");
  const values = parts.find((one) => one.kind === "ilst");
  if (names === undefined || values === undefined) return null;
  const at = boxes(view, names.from + 8, names.to).findIndex((one) => String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + one.from, one.to - one.from)) === "com.android.capture.fps");
  const held = at < 0 ? undefined : boxes(view, values.from, values.to).find((one) => view.getUint32(one.from - 4) === at + 1);
  const data = held === undefined ? null : inside(view, held, "data");
  const rate = data === null || view.getUint32(data.from) !== 23 ? NaN : view.getFloat32(data.from + 8);
  return rate > 0 && rate < 10_000 ? rate : null;
}

function readHead(view: DataView, fileSize: number): Clip | { why: ClipWhy } {
  const all: Box = { kind: "moov", from: 0, to: view.byteLength };
  const track = boxes(view, 0, view.byteLength).find((box) => {
    const about = box.kind === "trak" ? inside(view, box, "mdia", "hdlr") : null;
    return about !== null && kindAt(view, about.from + 8) === "vide";
  });
  if (track === undefined) return { why: "odd" };
  const table = inside(view, track, "mdia", "minf", "stbl");
  const clock = inside(view, track, "mdia", "mdhd");
  const shape = inside(view, track, "tkhd");
  if (table === null || clock === null || shape === null) return { why: "odd" };
  const parts = new Map(boxes(view, table.from, table.to).map((box) => [box.kind, box]));
  const [about, lengths, chunks, sizes] = ["stsd", "stts", "stsc", "stsz"].map((kind) => parts.get(kind));
  const places = parts.get("stco") ?? parts.get("co64");
  if (about === undefined || lengths === undefined || chunks === undefined || sizes === undefined || places === undefined) return { why: "odd" };

  const entry = boxes(view, about.from + 8, about.to)[0];
  const wanted = entry === undefined ? undefined : settings[entry.kind];
  if (entry === undefined || wanted === undefined) return { why: "codec" };
  const extra = boxes(view, entry.from + 78, entry.to).find((box) => box.kind === wanted);
  if (extra === undefined) return { why: "codec" };
  const bytes = new Uint8Array(view.buffer.slice(view.byteOffset + extra.from, view.byteOffset + extra.to));
  const codec = codecOf(entry.kind, bytes);
  if (codec === null) return { why: "codec" };

  const scale = view.getUint32(clock.from + (view.getUint8(clock.from) === 1 ? 20 : 12));
  const many = view.getUint32(sizes.from + 8);
  if (many === 0) return { why: "empty" };
  if (many > mostSamples || scale === 0) return { why: "odd" };
  const same = view.getUint32(sizes.from + 4);
  const samples: Sample[] = [];
  let time = 0;
  for (let n = 0, at = lengths.from + 8; n < view.getUint32(lengths.from + 4); n += 1, at += 8) {
    for (let k = view.getUint32(at); k > 0 && samples.length < many; k -= 1) {
      samples.push({ at: 0, size: same === 0 ? view.getUint32(sizes.from + 12 + samples.length * 4) : same, seconds: time, whole: false });
      time += view.getUint32(at + 4);
    }
  }
  if (samples.length !== many) return { why: "odd" };
  const later = parts.get("ctts");
  if (later !== undefined) {
    let n = 0;
    for (let k = 0, at = later.from + 8; k < view.getUint32(later.from + 4); k += 1, at += 8) for (let c = view.getUint32(at); c > 0 && n < many; c -= 1, n += 1) samples[n].seconds += view.getInt32(at + 4);
  }
  const first = samples.reduce((least, one) => Math.min(least, one.seconds), Infinity);
  for (const sample of samples) sample.seconds = (sample.seconds - first) / scale;
  const keys = parts.get("stss");
  if (keys === undefined) for (const sample of samples) sample.whole = true;
  else for (let n = 0; n < view.getUint32(keys.from + 4); n += 1) {
    const sample = samples[view.getUint32(keys.from + 8 + n * 4) - 1];
    if (sample !== undefined) sample.whole = true;
  }
  const real = capturedAt(view, all);
  const span = samples.reduce((most, one) => Math.max(most, one.seconds), 0);
  const slowed = real === null || span === 0 ? 1 : real / ((many - 1) / span);
  if (slowed > 1.5) for (const sample of samples) sample.seconds /= slowed;
  const wide = places.kind === "co64";
  const runs = view.getUint32(chunks.from + 4);
  const held = view.getUint32(places.from + 4);
  let sample = 0;
  for (let run = 0; run < runs; run += 1) {
    const at = chunks.from + 8 + run * 12;
    const until = run + 1 < runs ? view.getUint32(at + 12) : held + 1;
    for (let chunk = view.getUint32(at); chunk < until && chunk <= held; chunk += 1) {
      let spot = wide ? bigAt(view, places.from + 8 + (chunk - 1) * 8) : view.getUint32(places.from + 8 + (chunk - 1) * 4);
      for (let k = view.getUint32(at + 4); k > 0 && sample < many; k -= 1, sample += 1) {
        samples[sample].at = spot;
        spot += samples[sample].size;
        if (spot > fileSize) return { why: "odd" };
      }
    }
  }
  if (sample !== many) return { why: "odd" };

  const matrix = shape.from + (view.getUint8(shape.from) === 1 ? 52 : 40);
  const a = view.getInt32(matrix);
  const b = view.getInt32(matrix + 4);
  const turned = b > 0 ? 90 : b < 0 ? 270 : a < 0 ? 180 : 0;
  const whole = inside(view, all, "mvhd");
  const made = whole === null ? 0 : view.getUint8(whole.from) === 1 ? bigAt(view, whole.from + 4) : view.getUint32(whole.from + 4);
  return {
    codec,
    describes: entry.kind === "vp09" ? null : bytes,
    width: view.getUint16(entry.from + 24),
    height: view.getUint16(entry.from + 26),
    turned,
    filmed: made > since1904 + 946_684_800 ? (made - since1904) * 1000 : null,
    samples,
  };
}
