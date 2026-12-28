export type Bytes = Uint8Array<ArrayBuffer>;
export type Sample = { size: number; at: number; lasts: number; key: boolean };
export type Chunk = { offset: number; count: number };
export type Laid = { samples: Sample[]; chunks: Chunk[] };
export type Colour = { primaries: number; transfer: number; matrix: number; full: boolean };
export type Packet = { data: Uint8Array; lasts: number };
export type PictureTrack = Laid & { kind: "picture"; settings: Uint8Array; width: number; height: number; timescale: number; colour: Colour };
export type SoundTrack = Laid & { kind: "sound"; codec: "aac" | "opus"; settings: Uint8Array; channels: number; rate: number; timescale: number; skip: number; length: number };
export type Track = PictureTrack | SoundTrack;
export type SaidColour = { primaries?: string | null; transfer?: string | null; matrix?: string | null; fullRange?: boolean | null };
export type Weaver = { picture: Laid; sound: Laid; add(data: Uint8Array, at: number, lasts: number, key: boolean): void; finish(): void; size(): number };

const most32 = 0xffffffff;
const movieScale = 1000;
const chunkSeconds = 0.5;
const highProfiles: readonly number[] = [100, 110, 122, 144];
const aacRates: readonly number[] = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const primariesNumbers: Readonly<Record<string, number>> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const transferNumbers: Readonly<Record<string, number>> = { bt709: 1, smpte170m: 6, linear: 8, "iec61966-2-1": 13, pq: 16, hlg: 18 };
const matrixNumbers: Readonly<Record<string, number>> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 };

export function joined(pieces: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(pieces.reduce((sum, one) => sum + one.length, 0));
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}

function ascii(text: string): Bytes {
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
}

function u8(...values: number[]): Bytes {
  return Uint8Array.from(values);
}

function u16(...values: number[]): Bytes {
  return Uint8Array.from(values.flatMap((value) => [(value >>> 8) & 0xff, value & 0xff]));
}

function u32s(values: readonly number[]): Bytes {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  for (const [at, value] of values.entries()) view.setUint32(at * 4, value >>> 0);
  return out;
}

function u32(...values: number[]): Bytes {
  return u32s(values);
}

function u64s(values: readonly number[]): Bytes {
  const out = new Uint8Array(values.length * 8);
  const view = new DataView(out.buffer);
  for (const [at, value] of values.entries()) view.setBigUint64(at * 8, BigInt(value));
  return out;
}

function box(type: string, ...body: Uint8Array[]): Bytes {
  return joined([u32(8 + body.reduce((sum, one) => sum + one.length, 0)), ascii(type), ...body]);
}

function fullBox(type: string, version: number, flags: number, ...body: Uint8Array[]): Bytes {
  return box(type, u32((version << 24) | flags), ...body);
}

const upright = u32(0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000);

function runsOf(values: readonly number[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (out.length > 0 && out[out.length - 1] === value) out[out.length - 2] = (out[out.length - 2] as number) + 1;
    else out.push(1, value);
  }
  return out;
}

export function decodeTimes(samples: readonly Sample[]): { steps: number[]; offsets: number[]; shift: number } {
  const sorted = samples.map((one) => one.at).sort((a, b) => a - b);
  const last = samples.reduce<Sample | null>((late, one) => (late === null || one.at > late.at ? one : late), null);
  const shift = samples.reduce((most, one, n) => Math.max(most, (sorted[n] as number) - one.at), 0);
  return {
    steps: sorted.map((at, n) => (n + 1 < sorted.length ? (sorted[n + 1] as number) - at : (last?.lasts ?? 0))),
    offsets: samples.map((one, n) => one.at + shift - (sorted[n] as number)),
    shift,
  };
}

function sampleTables(track: Track, entry: Uint8Array, mediaAt: number, steps: readonly number[], offsets: readonly number[]): Bytes {
  const tables: Uint8Array[] = [fullBox("stsd", 0, 0, u32(1), entry)];
  const stepRuns = runsOf(steps);
  tables.push(fullBox("stts", 0, 0, u32(stepRuns.length / 2), u32s(stepRuns)));
  if (offsets.some((offset) => offset !== 0)) {
    const offsetRuns = runsOf(offsets);
    tables.push(fullBox("ctts", 0, 0, u32(offsetRuns.length / 2), u32s(offsetRuns)));
  }
  const keys = track.samples.flatMap((one, n) => (one.key ? [n + 1] : []));
  if (keys.length !== track.samples.length) tables.push(fullBox("stss", 0, 0, u32(keys.length), u32s(keys)));
  if (track.kind === "sound" && track.codec === "opus") {
    tables.push(fullBox("sgpd", 1, 0, ascii("roll"), u32(2, 1), u16(-4 & 0xffff)));
    tables.push(fullBox("sbgp", 0, 0, ascii("roll"), u32(1, track.samples.length, 1)));
  }
  const groups: number[] = [];
  for (const [n, chunk] of track.chunks.entries()) if (n === 0 || chunk.count !== (track.chunks[n - 1] as Chunk).count) groups.push(n + 1, chunk.count, 1);
  tables.push(fullBox("stsc", 0, 0, u32(groups.length / 3), u32s(groups)));
  tables.push(fullBox("stsz", 0, 0, u32(0, track.samples.length), u32s(track.samples.map((one) => one.size))));
  const places = track.chunks.map((chunk) => chunk.offset + mediaAt);
  const far = places.some((place) => place > most32);
  tables.push(fullBox(far ? "co64" : "stco", 0, 0, u32(places.length), far ? u64s(places) : u32s(places)));
  return box("stbl", ...tables);
}

function pictureEntry(track: PictureTrack, bitrate: number, biggest: number): Bytes {
  const { colour } = track;
  return box(
    "avc1",
    new Uint8Array(6),
    u16(1),
    new Uint8Array(16),
    u16(track.width, track.height),
    u32(0x00480000, 0x00480000, 0),
    u16(1),
    new Uint8Array(32),
    u16(0x0018, 0xffff),
    box("avcC", track.settings),
    box("colr", ascii("nclx"), u16(colour.primaries, colour.transfer, colour.matrix), u8(colour.full ? 0x80 : 0)),
    box("pasp", u32(1, 1)),
    box("btrt", u32(biggest, bitrate, bitrate)),
  );
}

function tagged(tag: number, ...body: Uint8Array[]): Bytes {
  const inside = joined(body);
  const long = inside.length;
  return joined([u8(tag, 0x80 | ((long >>> 21) & 0x7f), 0x80 | ((long >>> 14) & 0x7f), 0x80 | ((long >>> 7) & 0x7f), long & 0x7f), inside]);
}

function soundEntry(track: SoundTrack, bitrate: number, biggest: number): Bytes {
  const start = [new Uint8Array(6), u16(1), new Uint8Array(8), u16(track.channels, 16), new Uint8Array(4), u32((track.codec === "opus" ? 48000 : track.rate) * 65536)];
  if (track.codec === "opus") return box("Opus", ...start, box("dOps", track.settings), box("btrt", u32(biggest, bitrate, bitrate)));
  const decoder = tagged(4, u8(0x40, 0x15, (biggest >>> 16) & 0xff, (biggest >>> 8) & 0xff, biggest & 0xff), u32(bitrate, bitrate), tagged(5, track.settings));
  return box("mp4a", ...start, fullBox("esds", 0, 0, tagged(3, u16(0), u8(0), decoder, tagged(6, u8(2)))));
}

function trackBox(track: Track, id: number, mediaAt: number): { bytes: Bytes; ms: number } {
  const { steps, offsets, shift } = decodeTimes(track.samples);
  const whole = steps.reduce((sum, step) => sum + step, 0);
  const picture = track.kind === "picture";
  const ms = Math.round(((picture ? whole : track.length) * movieScale) / track.timescale);
  const bytes = track.samples.reduce((sum, one) => sum + one.size, 0);
  const biggest = track.samples.reduce((most, one) => Math.max(most, one.size), 0);
  const bitrate = Math.round((bytes * 8 * track.timescale) / Math.max(1, whole));
  const entry = track.kind === "picture" ? pictureEntry(track, bitrate, biggest) : soundEntry(track, bitrate, biggest);
  const made = box(
    "trak",
    fullBox("tkhd", 0, 3, u32(0, 0, id, 0, ms), new Uint8Array(8), u16(0, picture ? 0 : 1, picture ? 0 : 0x0100, 0), upright, u32(picture ? track.width * 65536 : 0, picture ? track.height * 65536 : 0)),
    box("edts", fullBox("elst", 0, 0, u32(1, ms, picture ? shift : track.skip), u16(1, 0))),
    box(
      "mdia",
      fullBox("mdhd", 0, 0, u32(0, 0, track.timescale, whole), u16(0x55c4, 0)),
      fullBox("hdlr", 0, 0, u32(0), ascii(picture ? "vide" : "soun"), new Uint8Array(12), ascii(picture ? "Picture\0" : "Sound\0")),
      box(
        "minf",
        picture ? fullBox("vmhd", 0, 1, new Uint8Array(8)) : fullBox("smhd", 0, 0, new Uint8Array(4)),
        box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1))),
        sampleTables(track, entry, mediaAt, steps, offsets),
      ),
    ),
  );
  return { bytes: made, ms };
}

function movieBox(tracks: readonly Track[], mediaAt: number): Bytes {
  const made = tracks.map((track, n) => trackBox(track, n + 1, mediaAt));
  const longest = made.reduce((most, one) => Math.max(most, one.ms), 0);
  return box("moov", fullBox("mvhd", 0, 0, u32(0, 0, movieScale, longest, 0x00010000), u16(0x0100), new Uint8Array(10), upright, new Uint8Array(24), u32(tracks.length + 1)), ...made.map((one) => one.bytes));
}

export function mp4Start(tracks: readonly Track[], mediaBytes: number): Bytes {
  const kind = box("ftyp", ascii("isom"), u32(0x200), ascii("isomiso2avc1mp41"));
  const media = mediaBytes + 8 > most32 ? joined([u32(1), ascii("mdat"), u64s([mediaBytes + 16])]) : joined([u32(mediaBytes + 8), ascii("mdat")]);
  let mediaAt = 0;
  let movie = movieBox(tracks, mediaAt);
  while (mediaAt !== kind.length + movie.length + media.length) {
    mediaAt = kind.length + movie.length + media.length;
    movie = movieBox(tracks, mediaAt);
  }
  return joined([kind, movie, media]);
}

export function weaver(write: (piece: Bytes) => void, pictureScale: number, soundScale: number, packets: readonly Packet[]): Weaver {
  const picture: Laid = { samples: [], chunks: [] };
  const sound: Laid = { samples: [], chunks: [] };
  let held: Uint8Array[] = [];
  let size = 0;
  let filmed = 0;
  let cutAt = 0;
  let heard = 0;
  let nextPacket = 0;
  const put = (pieces: readonly Uint8Array[], into: Laid): void => {
    if (pieces.length === 0) return;
    const piece = joined(pieces);
    into.chunks.push({ offset: size, count: pieces.length });
    size += piece.length;
    write(piece);
  };
  const cut = (all: boolean): void => {
    put(held, picture);
    held = [];
    cutAt = filmed;
    const pieces: Uint8Array[] = [];
    while (nextPacket < packets.length && (all || heard / soundScale < filmed / pictureScale)) {
      const packet = packets[nextPacket] as Packet;
      pieces.push(packet.data);
      sound.samples.push({ size: packet.data.length, at: heard, lasts: packet.lasts, key: true });
      heard += packet.lasts;
      nextPacket += 1;
    }
    put(pieces, sound);
  };
  return {
    picture,
    sound,
    add: (data, at, lasts, key) => {
      picture.samples.push({ size: data.length, at, lasts, key });
      held.push(data);
      filmed += lasts;
      if (filmed - cutAt >= chunkSeconds * pictureScale) cut(false);
    },
    finish: () => cut(true),
    size: () => size,
  };
}

export function unitsOf(stream: Uint8Array): Uint8Array[] {
  const starts: number[] = [];
  for (let at = 0; at + 2 < stream.length; at += 1) {
    if (stream[at] !== 0 || stream[at + 1] !== 0 || stream[at + 2] !== 1) continue;
    starts.push(at + 3);
    at += 2;
  }
  return starts.map((start, n) => {
    let end = n + 1 < starts.length ? (starts[n + 1] as number) - 3 : stream.length;
    while (end > start && stream[end - 1] === 0) end -= 1;
    return stream.subarray(start, end);
  });
}

function unitKind(unit: Uint8Array): number {
  return (unit[0] as number) & 31;
}

export function measured(units: readonly Uint8Array[]): Bytes {
  return joined(units.filter((unit) => unit.length > 0 && ![7, 8, 9].includes(unitKind(unit))).flatMap((unit) => [u32(unit.length), unit]));
}

export function settingsFrom(units: readonly Uint8Array[]): Bytes | null {
  const sequence = units.find((unit) => unit.length > 3 && unitKind(unit) === 7);
  const picture = units.find((unit) => unit.length > 1 && unitKind(unit) === 8);
  if (sequence === undefined || picture === undefined) return null;
  const profile = sequence[1] as number;
  const start = u8(1, profile, sequence[2] as number, sequence[3] as number, 0xff, 0xe1);
  return joined([start, u16(sequence.length), sequence, u8(1), u16(picture.length), picture, highProfiles.includes(profile) ? u8(0xfd, 0xf8, 0xf8, 0) : u8()]);
}

export function settingsLookRight(settings: Uint8Array): boolean {
  if (settings.length < 11 || settings[0] !== 1 || settings[4] !== 0xff || settings[5] !== 0xe1) return false;
  const view = new DataView(settings.buffer, settings.byteOffset, settings.byteLength);
  const sequence = settings.subarray(8, 8 + view.getUint16(6));
  const next = 8 + view.getUint16(6);
  if (settings.length < next + 5 || unitKind(sequence) !== 7 || sequence[1] !== settings[1] || sequence[3] !== settings[3] || settings[next] !== 1) return false;
  const end = next + 3 + view.getUint16(next + 1);
  const picture = settings.subarray(next + 3, end);
  if (settings.length < end || picture.length < 2 || unitKind(picture) !== 8 || picture[1] === picture[0]) return false;
  return !highProfiles.includes(settings[1] as number) || settings.length >= end + 4;
}

export function aacSettings(rate: number, channels: number): Bytes | null {
  const place = aacRates.indexOf(rate);
  return place === -1 ? null : u16((2 << 11) | (place << 7) | (channels << 3));
}

export function opusSettings(said: Uint8Array | null, channels: number, rate: number): { settings: Bytes; skip: number } {
  if (said === null || said.length < 19) return { settings: joined([u8(0, channels), u16(312), u32(rate), u16(0), u8(0)]), skip: 312 };
  const view = new DataView(said.buffer, said.byteOffset, said.byteLength);
  const skip = view.getUint16(10, true);
  return { settings: joined([u8(0, said[9] as number), u16(skip), u32(view.getUint32(12, true)), u16(view.getUint16(16, true)), said.subarray(18)]), skip };
}

export function colourOf(said: SaidColour | null | undefined): Colour {
  return { primaries: primariesNumbers[said?.primaries ?? ""] ?? 1, transfer: transferNumbers[said?.transfer ?? ""] ?? 1, matrix: matrixNumbers[said?.matrix ?? ""] ?? 1, full: said?.fullRange ?? false };
}
