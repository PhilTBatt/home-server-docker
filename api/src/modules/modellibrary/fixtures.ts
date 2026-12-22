import { crc32, deflateRawSync } from "node:zlib";

export type ZipPart = { name: string; data: Buffer | string; stored?: boolean; saysBytes?: number };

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

function u64(value: number): Buffer {
  const out = Buffer.alloc(8);
  out.writeBigUInt64LE(BigInt(value));
  return out;
}

export function makeZip(parts: readonly ZipPart[], wide = false): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let at = 0;
  for (const part of parts) {
    const data = typeof part.data === "string" ? Buffer.from(part.data, "utf8") : part.data;
    const method = part.stored === true ? 0 : 8;
    const packed = method === 8 ? deflateRawSync(data) : data;
    const name = Buffer.from(part.name, "utf8");
    const bytes = part.saysBytes ?? data.length;
    const crc = crc32(data) >>> 0;
    const localExtra = wide ? Buffer.concat([u16(1), u16(16), u64(bytes), u64(packed.length)]) : Buffer.alloc(0);
    const local = Buffer.concat([u32(0x04034b50), u16(wide ? 45 : 20), u16(0x0800), u16(method), u16(0), u16(0x5a21), u32(crc), u32(wide ? 0xffffffff : packed.length), u32(wide ? 0xffffffff : bytes), u16(name.length), u16(localExtra.length), name, localExtra, packed]);
    const centralExtra = wide ? Buffer.concat([u16(1), u16(24), u64(bytes), u64(packed.length), u64(at)]) : Buffer.alloc(0);
    central.push(Buffer.concat([u32(0x02014b50), u16(45), u16(wide ? 45 : 20), u16(0x0800), u16(method), u16(0), u16(0x5a21), u32(crc), u32(wide ? 0xffffffff : packed.length), u32(wide ? 0xffffffff : bytes), u16(name.length), u16(centralExtra.length), u16(0), u16(0), u16(0), u32(0), u32(wide ? 0xffffffff : at), name, centralExtra]));
    locals.push(local);
    at += local.length;
  }
  const list = Buffer.concat(central);
  const count = parts.length;
  const end64 = wide ? Buffer.concat([u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0), u64(count), u64(count), u64(list.length), u64(at), u32(0x07064b50), u32(0), u64(at + list.length), u32(1)]) : Buffer.alloc(0);
  const end = wide ? Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(0xffff), u16(0xffff), u32(0xffffffff), u32(0xffffffff), u16(0)]) : Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(count), u16(count), u32(list.length), u32(at), u16(0)]);
  return Buffer.concat([...locals, list, end64, end]);
}

const head = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">';

export function tetra(size: number, at: readonly [number, number, number] = [0, 0, 0]): string {
  const [x, y, z] = at;
  return `<mesh><vertices><vertex x="${x}" y="${y}" z="${z}"/><vertex x="${x + size}" y="${y}" z="${z}"/><vertex x="${x}" y="${y + size}" z="${z}"/><vertex x="${x}" y="${y}" z="${z + size}"/></vertices><triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="3" v3="2"/><triangle v1="1" v2="2" v3="3"/></triangles></mesh>`;
}

export function modelXml(inside: string, unit = "millimeter"): string {
  return `${head.replace('unit="millimeter"', `unit="${unit}"`)}\n${inside}\n</model>\n`;
}

export const bambuRoot = modelXml(`<metadata name="Application">BambuStudio-02.00.00.00</metadata>
 <resources>
  <object id="2" p:UUID="00000001-61cb-4c03-9d28-80fed5dfa1dc" type="model">
   <components>
    <component p:path="/3D/Objects/object_1.model" objectid="1" p:UUID="00010000-b206-40ff-9872-83e8017abed1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
    <component p:path="/3D/Objects/object_1.model" objectid="2" transform="1 0 0 0 1 0 0 0 1 5 5 5"/>
   </components>
  </object>
  <object id="4" p:UUID="00000002-61cb-4c03-9d28-80fed5dfa1dc" type="model">
   <components>
    <component p:path="/3D/Objects/object_2.model" objectid="1" transform="-1 0 0 0 1 0 0 0 1 0 0 0"/>
   </components>
  </object>
 </resources>
 <build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369">
  <item objectid="2" p:UUID="00000002-b1ec-4553-aec9-835e5b724bb4" transform="1 0 0 0 1 0 0 0 1 100 50 0" printable="1"/>
  <item objectid="4" p:UUID="00000004-b1ec-4553-aec9-835e5b724bb4" transform="1 0 0 0 1 0 0 0 1 400 50 0" printable="1"/>
 </build>`);

export const bambuObjects1 = modelXml(`<resources>
  <object id="1" p:UUID="00010000-81cb-4c03-9d28-80fed5dfa1dc" type="model">${tetra(10)}</object>
  <object id="2" p:UUID="00020000-81cb-4c03-9d28-80fed5dfa1dc" type="model">${tetra(3)}</object>
 </resources>
 <build/>`);

export const bambuObjects2 = modelXml(`<resources>
  <object id="1" p:UUID="00010000-91cb-4c03-9d28-80fed5dfa1dc" type="model">${tetra(20, [1, 2, 3])}</object>
 </resources>
 <build/>`);

export const bambuSettings = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="2">
    <metadata key="name" value="Cable clip"/>
    <metadata key="extruder" value="1"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="clip body"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
    </part>
    <part id="2" subtype="modifier_part">
      <metadata key="name" value="stronger here"/>
    </part>
  </object>
  <object id="4">
    <metadata key="name" value="Hook &amp; plate"/>
    <metadata key="extruder" value="1"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="hook"/>
      <metadata key="extruder" value="2"/>
    </part>
  </object>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value="Clips"/>
    <metadata key="locked" value="false"/>
    <model_instance>
      <metadata key="object_id" value="2"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="463"/>
    </model_instance>
  </plate>
  <plate>
    <metadata key="plater_id" value="2"/>
    <metadata key="plater_name" value=""/>
    <model_instance>
      <metadata key="object_id" value="4"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="482"/>
    </model_instance>
  </plate>
  <assemble>
   <assemble_item object_id="2" instance_id="0" transform="1 0 0 0 1 0 0 0 1 0 0 0" offset="0 0 0" />
  </assemble>
</config>
`;

export const bambuProject = JSON.stringify({ filament_colour: ["#FF0000", "#00FF00FF"], filament_type: ["PLA", "PLA"] });

export function tinyPng(width = 512, height = 512): Buffer {
  const header = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header);
  header.writeUInt32BE(13, 8);
  header.write("IHDR", 12, "latin1");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  header[24] = 8;
  header[25] = 6;
  return Buffer.concat([header, Buffer.alloc(24, 1)]);
}

export function bambuParts(more: readonly ZipPart[] = []): ZipPart[] {
  return [
    { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
    { name: "Metadata/plate_1.png", data: tinyPng(), stored: true },
    { name: "Metadata/plate_1_small.png", data: tinyPng(128, 128), stored: true },
    { name: "Metadata/plate_2.png", data: tinyPng(), stored: true },
    { name: rootName, data: bambuRoot },
    { name: "3D/Objects/object_1.model", data: bambuObjects1 },
    { name: "3D/Objects/object_2.model", data: bambuObjects2 },
    { name: "Metadata/model_settings.config", data: bambuSettings },
    { name: "Metadata/project_settings.config", data: bambuProject },
    ...more,
  ];
}

export const rootName = "3D/3dmodel.model";

export function plainThreeMf(inside = `<resources><object id="1" type="model">${tetra(10)}</object></resources><build><item objectid="1"/></build>`, unit = "millimeter"): Buffer {
  return makeZip([{ name: rootName, data: modelXml(inside, unit) }]);
}

export function binaryStl(triangles = 4): Buffer {
  const out = Buffer.alloc(84 + triangles * 50);
  out.write("made by a test", 0, "latin1");
  out.writeUInt32LE(triangles, 80);
  const corners: [number, number, number][][] = [
    [[0, 0, 0], [0, 10, 0], [10, 0, 0]],
    [[0, 0, 0], [10, 0, 0], [0, 0, 10]],
    [[0, 0, 0], [0, 0, 10], [0, 10, 0]],
    [[10, 0, 0], [0, 10, 0], [0, 0, 10]],
  ];
  for (let t = 0; t < triangles; t++) {
    const base = 84 + t * 50 + 12;
    corners[t % 4].forEach((corner, c) => corner.forEach((value, axis) => out.writeFloatLE(value, base + c * 12 + axis * 4)));
  }
  return out;
}
