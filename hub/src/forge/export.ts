export type Lump = { name: string; positions: Float32Array; indices: Uint32Array };
export type FileKind = "stl" | "3mf";

export const fileKinds: readonly FileKind[] = ["stl", "3mf"];
export const mostExportBytes = 24 * 1024 * 1024;

const table = (() => {
  const made = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    made[n] = c >>> 0;
  }
  return made;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let at = 0; at < bytes.length; at += 1) c = (table[(c ^ (bytes[at] as number)) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at += 1) out[at] = text.charCodeAt(at) & 0x7f;
  return out;
}

export function zipOf(files: readonly { name: string; data: Uint8Array }[]): Uint8Array {
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = ascii(file.name);
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0x21, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, file.data.length, true);
    view.setUint32(22, file.data.length, true);
    view.setUint16(26, name.length, true);
    local.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const seen = new DataView(entry.buffer);
    seen.setUint32(0, 0x02014b50, true);
    seen.setUint16(4, 20, true);
    seen.setUint16(6, 20, true);
    seen.setUint16(14, 0x21, true);
    seen.setUint32(16, crc, true);
    seen.setUint32(20, file.data.length, true);
    seen.setUint32(24, file.data.length, true);
    seen.setUint16(28, name.length, true);
    seen.setUint32(42, offset, true);
    entry.set(name, 46);
    locals.push(local, file.data);
    central.push(entry);
    offset += local.length + file.data.length;
  }
  const centralBytes = central.reduce((sum, one) => sum + one.length, 0);
  const end = new Uint8Array(22);
  const last = new DataView(end.buffer);
  last.setUint32(0, 0x06054b50, true);
  last.setUint16(8, files.length, true);
  last.setUint16(10, files.length, true);
  last.setUint32(12, centralBytes, true);
  last.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralBytes + 22);
  let at = 0;
  for (const piece of [...locals, ...central, end]) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}

export function trianglesIn(lumps: readonly Lump[]): number {
  return lumps.reduce((sum, lump) => sum + lump.indices.length / 3, 0);
}

export function stlOf(lumps: readonly Lump[]): Uint8Array {
  const count = trianglesIn(lumps);
  const out = new Uint8Array(84 + count * 50);
  out.set(ascii("Home Hub Design studio"), 0);
  const view = new DataView(out.buffer);
  view.setUint32(80, count, true);
  let at = 84;
  for (const lump of lumps) {
    const p = lump.positions;
    for (let t = 0; t < lump.indices.length; t += 3) {
      const a = (lump.indices[t] as number) * 3;
      const b = (lump.indices[t + 1] as number) * 3;
      const c = (lump.indices[t + 2] as number) * 3;
      const ux = (p[b] as number) - (p[a] as number);
      const uy = (p[b + 1] as number) - (p[a + 1] as number);
      const uz = (p[b + 2] as number) - (p[a + 2] as number);
      const vx = (p[c] as number) - (p[a] as number);
      const vy = (p[c + 1] as number) - (p[a + 1] as number);
      const vz = (p[c + 2] as number) - (p[a + 2] as number);
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const long = Math.hypot(nx, ny, nz) || 1;
      nx /= long;
      ny /= long;
      nz /= long;
      view.setFloat32(at, nx, true);
      view.setFloat32(at + 4, ny, true);
      view.setFloat32(at + 8, nz, true);
      for (const [corner, from] of [a, b, c].entries()) for (let k = 0; k < 3; k += 1) view.setFloat32(at + 12 + corner * 12 + k * 4, p[from + k] as number, true);
      at += 50;
    }
  }
  return out;
}

function plainName(name: string): string {
  return name.replace(/[^A-Za-z0-9 .,:+()'/_-]/g, " ").replace(/&/g, " ").trim().slice(0, 60) || "Part";
}

function round(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

export function modelXmlOf(lumps: readonly Lump[]): string {
  const objects = lumps.map((lump, at) => {
    const corners: string[] = [];
    for (let v = 0; v < lump.positions.length; v += 3) corners.push(`<vertex x="${round(lump.positions[v] as number)}" y="${round(lump.positions[v + 1] as number)}" z="${round(lump.positions[v + 2] as number)}"/>`);
    const faces: string[] = [];
    for (let t = 0; t < lump.indices.length; t += 3) faces.push(`<triangle v1="${lump.indices[t]}" v2="${lump.indices[t + 1]}" v3="${lump.indices[t + 2]}"/>`);
    return `<object id="${at + 1}" type="model" name="${plainName(lump.name)}"><mesh><vertices>${corners.join("")}</vertices><triangles>${faces.join("")}</triangles></mesh></object>`;
  });
  const items = lumps.map((_lump, at) => `<item objectid="${at + 1}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">Home Hub Design studio</metadata><resources>${objects.join("")}</resources><build>${items.join("")}</build></model>`;
}

export const contentTypesXml = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
export const relsXml = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';

export function threeMfOf(lumps: readonly Lump[]): Uint8Array {
  return zipOf([
    { name: "[Content_Types].xml", data: ascii(contentTypesXml) },
    { name: "_rels/.rels", data: ascii(relsXml) },
    { name: "3D/3dmodel.model", data: ascii(modelXmlOf(lumps)) },
  ]);
}

export function fileOf(kind: FileKind, lumps: readonly Lump[]): Uint8Array {
  return kind === "stl" ? stlOf(lumps) : threeMfOf(lumps);
}
