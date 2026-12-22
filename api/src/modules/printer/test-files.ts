import { crc32, deflateRawSync } from "node:zlib";

export type ZipPart = { name: string; data: Buffer | string; stored?: boolean };
export type MadePlate = { plate: number; model?: string | null; seconds?: number; grams?: number; filaments?: { id: number; type: string; colour: string; grams: number }[]; gcode?: string | null; picture?: Buffer | null };

function u16(value: number): Buffer {
  const out = Buffer.alloc(2);
  out.writeUInt16LE(value);
  return out;
}

function u32(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32LE(value >>> 0);
  return out;
}

export function zipOf(parts: readonly ZipPart[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let at = 0;
  for (const part of parts) {
    const data = typeof part.data === "string" ? Buffer.from(part.data, "utf8") : part.data;
    const method = part.stored === true ? 0 : 8;
    const packed = method === 8 ? deflateRawSync(data) : data;
    const name = Buffer.from(part.name, "utf8");
    const head = Buffer.concat([u16(20), u16(0x0800), u16(method), u16(0), u16(0x5a21), u32(crc32(data)), u32(packed.length), u32(data.length), u16(name.length), u16(0)]);
    const local = Buffer.concat([u32(0x04034b50), head, name, packed]);
    central.push(Buffer.concat([u32(0x02014b50), u16(20), head, u16(0), u16(0), u16(0), u32(0), u32(at), name]));
    locals.push(local);
    at += local.length;
  }
  const list = Buffer.concat(central);
  return Buffer.concat([...locals, list, u32(0x06054b50), u16(0), u16(0), u16(parts.length), u16(parts.length), u32(list.length), u32(at), u16(0)]);
}

export function pngOf(wide = 512, high = 512): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(wide, 0);
  header.writeUInt32BE(high, 4);
  header[8] = 8;
  header[9] = 6;
  const chunk = (type: string, data: Buffer) => Buffer.concat([u32be(data.length), Buffer.from(type, "latin1"), data, u32be(crc32(Buffer.concat([Buffer.from(type, "latin1"), data])))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IEND", Buffer.alloc(0))]);
}

function u32be(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value >>> 0);
  return out;
}

export function sliceInfoOf(plates: readonly MadePlate[]): string {
  const blocks = plates.map((plate) => {
    const model = plate.model === undefined ? "N2S" : plate.model;
    const filaments = (plate.filaments ?? [{ id: 1, type: "PLA", colour: "#161616", grams: plate.grams ?? 12.34 }]).map((one) => `    <filament id="${one.id}" tray_info_idx="GFL99" type="${one.type}" color="${one.colour}" used_m="1.00" used_g="${one.grams}" />`).join("\n");
    return `  <plate>\n    <metadata key="index" value="${plate.plate}"/>\n${model === null ? "" : `    <metadata key="printer_model_id" value="${model}"/>\n`}    <metadata key="nozzle_diameters" value="0.4"/>\n    <metadata key="prediction" value="${plate.seconds ?? 5450}"/>\n    <metadata key="weight" value="${plate.grams ?? 12.34}"/>\n    <object identify_id="1" name="thing.stl" skipped="false" />\n${filaments}\n  </plate>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <header>\n    <header_item key="X-BBL-Client-Type" value="slicer"/>\n    <header_item key="X-BBL-Client-Version" value="02.00.00.00"/>\n  </header>\n${blocks.join("\n")}\n</config>\n`;
}

export function gcodeOf(plate: number): string {
  return `; made-up instructions for plate ${plate}\nG28\nG1 X10 Y10 Z0.2 F3000\nM104 S0\n`;
}

export function slicedOf(plates: readonly MadePlate[] = [{ plate: 1 }], extra: readonly ZipPart[] = [], info: string | null = sliceInfoOf(plates)): Buffer {
  const parts: ZipPart[] = [{ name: "[Content_Types].xml", data: "<Types/>" }, { name: "3D/3dmodel.model", data: "<model/>" }];
  for (const plate of plates) {
    const picture = plate.picture === undefined ? pngOf() : plate.picture;
    if (picture !== null) parts.push({ name: `Metadata/plate_${plate.plate}.png`, data: picture, stored: true });
  }
  if (info !== null) parts.push({ name: "Metadata/slice_info.config", data: info });
  for (const plate of plates) {
    const gcode = plate.gcode === undefined ? gcodeOf(plate.plate) : plate.gcode;
    if (gcode !== null) parts.push({ name: `Metadata/plate_${plate.plate}.gcode`, data: gcode });
  }
  return zipOf([...parts, ...extra]);
}
