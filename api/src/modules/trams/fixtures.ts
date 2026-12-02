import { crc32, deflateRawSync } from "node:zlib";

export type ZipFile = { name: string; text: string | Buffer; stored?: boolean; claimedSize?: number; encrypted?: boolean };

export function zipOf(files: ZipFile[]): Buffer {
  const locals: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const data = Buffer.isBuffer(file.text) ? file.text : Buffer.from(file.text, "utf8");
    const packed = file.stored === true ? data : deflateRawSync(data);
    const name = Buffer.from(file.name, "utf8");
    const size = file.claimedSize ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(file.encrypted === true ? 1 : 0, 6);
    local.writeUInt16LE(file.stored === true ? 0 : 8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(file.encrypted === true ? 1 : 0, 8);
    entry.writeUInt16LE(file.stored === true ? 0 : 8, 10);
    entry.writeUInt32LE(crc32(data), 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(size, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    entries.push(entry, name);
    offset += 30 + name.length + packed.length;
  }
  const list = Buffer.concat(entries);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, list, end]);
}

export const sampleFeed: Record<string, string> = {
  "routes.txt": "route_id,agency_id,route_short_name,route_type\nR1,MET,Blue,0\nR2,BUS,99,3\n",
  "trips.txt": "\uFEFFroute_id,service_id,trip_id,trip_headsign\r\nR1,WK,T1,Far End\r\nR1,WK,T2,\r\nR1,SAT,T3,Far End (Manchester Metrolink)\r\nR1,WK,T4,Top End\r\nR2,WK,T5,Bus Town\r\nR1,LATE,T6,\"Far End, via Quay\"\r\n",
  "stops.txt": "stop_id,stop_name,parent_station,location_type\nS1,Example Square (Manchester Metrolink),,1\nS1A,Example Square (Manchester Metrolink),S1,0\nS1B,Platform B,S1,0\nQ1,Example Quay (Manchester Metrolink),,0\nF1,Far End (Manchester Metrolink),,0\nTE,Top End Metrolink,,0\nB1,Example Square (Stop A),,0\n",
  "stop_times.txt": [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    "T1,07:59:00,08:00:00,S1A,1",
    "T1,08:10:00,08:10:00,Q1,2",
    "T1,08:20:00,08:20:00,F1,3",
    "T2,08:20:00,08:20:00,F1,1",
    "\"T2\",\"08:30:00\",\"08:30:00\",\"Q1\",\"2\"",
    "T2,08:40:00,08:40:00,S1B,3",
    "T3,09:00:00,09:00:00,S1B,1",
    "T3,09:10:00,,Q1,2",
    "T4,08:05:00,08:05:00,S1A,1",
    "T4,08:25:00,08:25:00,TE,2",
    "T5,08:02:00,08:02:00,S1A,1",
    "T5,08:12:00,08:12:00,Q1,2",
    "T6,24:10:00,24:10:00,S1A,1",
    "T6,24:20:00,24:20:00,Q1,2",
    "T6,24:30:00,24:30:00,F1,3",
    "",
  ].join("\n"),
  "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261101,20261231\nSAT,0,0,0,0,0,1,0,20261101,20261231\nLATE,1,1,1,1,1,1,1,20261101,20261231\nUNUSED,1,1,1,1,1,1,1,20261101,20261231\n",
  "calendar_dates.txt": "service_id,date,exception_type\nWK,20261225,2\nSAT,20261225,1\nUNUSED,20261225,1\n",
};

export const sampleStops = { out: { from: "Example Square", to: "Example Quay" }, home: { from: "Example Quay", to: "Example Square" } };

export function sampleZip(): Buffer {
  return zipOf(Object.entries(sampleFeed).map(([name, text]) => ({ name: `gtfs/${name}`, text })));
}
