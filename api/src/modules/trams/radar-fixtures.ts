import type { Lines } from "./gtfs.js";

function curve(from: [number, number], to: [number, number], steps: number, bend: number): string[] {
  const points: string[] = [];
  for (let index = 0; index <= steps; index++) {
    const share = index / steps;
    const lon = from[0] + (to[0] - from[0]) * share;
    const lat = from[1] + (to[1] - from[1]) * share + Math.sin(share * Math.PI) * bend;
    points.push(`${lat.toFixed(6)},${lon.toFixed(6)}`);
  }
  return points;
}

export const radarPlaces = { alder: [3.0, 55.0], birch: [3.02, 55.0], cedar: [3.04, 55.0], dell: [3.06, 55.0], elm: [3.04, 55.02] } as const;

function shapeRows(id: string, legs: [number, number][], start = 1): string[] {
  const rows: string[] = [];
  let sequence = start;
  for (let leg = 0; leg < legs.length - 1; leg++) {
    const points = curve(legs[leg], legs[leg + 1], 20, 0.0004);
    for (const [index, point] of points.entries()) {
      if (leg > 0 && index === 0) continue;
      rows.push(`${id},${point},${sequence++}`);
    }
  }
  return rows;
}

const east: [number, number][] = [radarPlaces.alder as unknown as [number, number], radarPlaces.birch as unknown as [number, number], radarPlaces.cedar as unknown as [number, number], radarPlaces.dell as unknown as [number, number]];

export const radarFeed: Record<string, string> = {
  "routes.txt": "route_id,agency_id,route_short_name,route_type\nM1,MET,Line,0\nB9,BUS,9,3\n",
  "trips.txt": ["route_id,service_id,trip_id,trip_headsign,shape_id", "M1,ALL,E1,Dell End,SE", "M1,ALL,W1,Alder Cross (Made-up Metrolink),SW", "M1,ALL,Q1,Elm Quay,", "M1,ALL,E2,Dell End,SE", "M1,LATE,E3,Dell End,SE", "B9,ALL,X1,Bus Town,", ""].join("\n"),
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station",
    "ST-A,Alder Cross (Made-up Metrolink),55.000000,3.000000,1,",
    "ST-A1,Alder Cross (Made-up Metrolink),55.000050,3.000000,0,ST-A",
    "ST-A2,Alder Cross (Made-up Metrolink),54.999950,3.000000,0,ST-A",
    "ST-B,Birch Lane (Made-up Metrolink),,,1,",
    "ST-B1,Birch Lane (Made-up Metrolink),55.000050,3.020000,0,ST-B",
    "ST-B2,Birch Lane (Made-up Metrolink),54.999950,3.020000,0,ST-B",
    "ST-C,Cedar Hill (Made-up Metrolink),55.000000,3.040000,1,",
    "ST-C1,Cedar Hill (Made-up Metrolink),55.000000,3.040000,0,ST-C",
    "ST-D,Dell End (Made-up Metrolink),55.000000,3.060000,0,",
    "ST-E,Elm Quay (Made-up Metrolink),55.020000,3.040000,0,",
    "BS-1,Bus Town (Stop A),55.100000,3.100000,0,",
    "",
  ].join("\n"),
  "stop_times.txt": [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    "E1,08:00:00,08:00:00,ST-A1,1",
    "E1,08:02:00,08:02:00,ST-B1,2",
    "E1,08:04:00,08:04:00,ST-C1,3",
    "E1,08:06:00,08:06:00,ST-D,4",
    "E2,08:10:00,08:10:00,ST-A1,1",
    "E2,08:12:00,08:12:00,ST-B1,2",
    "E2,08:15:00,08:15:00,ST-C1,3",
    "E2,08:17:00,08:17:00,ST-D,4",
    "E3,23:58:00,23:58:00,ST-A1,1",
    "E3,24:00:00,24:00:00,ST-B1,2",
    "E3,24:02:00,24:02:00,ST-C1,3",
    "E3,24:04:00,24:04:00,ST-D,4",
    "W1,08:01:00,08:01:00,ST-D,1",
    "W1,08:03:00,08:03:00,ST-C1,2",
    "W1,08:05:00,08:05:00,ST-B2,3",
    "W1,08:07:00,08:07:00,ST-A2,4",
    "Q1,08:00:00,08:00:00,ST-A1,1",
    "Q1,08:02:00,08:02:00,ST-B1,2",
    "Q1,08:04:00,08:04:00,ST-C1,3",
    "Q1,08:08:00,08:08:00,ST-E,4",
    "X1,08:00:00,08:00:00,BS-1,1",
    "X1,08:09:00,08:09:00,ST-A1,2",
    "",
  ].join("\n"),
  "shapes.txt": ["shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence", ...shapeRows("SE", east), ...shapeRows("SW", [...east].reverse()), "SZ,1.0,1.0,1", ""].join("\n"),
  "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nALL,1,1,1,1,1,1,1,20261101,20261231\nLATE,1,1,1,1,1,0,0,20261101,20261231\n",
};

export function linesFrom(files: Record<string, string>): Lines {
  return (name) => {
    const text = files[name];
    return text === undefined
      ? null
      : (async function* () {
          for (const line of text.split("\n")) yield line.replace(/\r$/, "");
        })();
  };
}

export function liveRow(fields: Record<string, unknown>): Record<string, unknown> {
  return { Id: 1, Line: "Made-up Line", TLAREF: "TST", PIDREF: "TST-TPID01", StationLocation: "Cedar Hill", AtcoCode: "", Direction: "Outgoing", Dest0: "", Carriages0: "", Status0: "", Wait0: "", Dest1: "", Carriages1: "", Status1: "", Wait1: "", Dest2: "", Carriages2: "", Status2: "", Wait2: "", Dest3: "", Carriages3: "", Status3: "", Wait3: "", MessageBoard: "<no message>", LastUpdated: "2026-12-01T08:03:00Z", ...fields };
}
