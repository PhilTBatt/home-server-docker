export type MadeUpOrbit = { radiusKm: number; tilt: number; node: number; start: number };

export const madeUpOrbit: MadeUpOrbit = { radiusKm: 6_790, tilt: 51.6, node: 40, start: Date.parse("2026-12-20T12:00:00Z") };
const pull = 398_600.4418;

export function madeUpPlace(orbit: MadeUpOrbit, at: number): { place: [number, number, number]; speed: [number, number, number] } {
  const radians = Math.PI / 180;
  const rate = Math.sqrt(pull / orbit.radiusKm ** 3);
  const turn = (rate * (at - orbit.start)) / 1000;
  const [ci, si, cn, sn] = [Math.cos(orbit.tilt * radians), Math.sin(orbit.tilt * radians), Math.cos(orbit.node * radians), Math.sin(orbit.node * radians)];
  const spun = (x: number, y: number): [number, number, number] => [x * cn - y * ci * sn, x * sn + y * ci * cn, y * si];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return { place: spun(orbit.radiusKm * c, orbit.radiusKm * s), speed: spun(-orbit.radiusKm * rate * s, orbit.radiusKm * rate * c) };
}

export function dayOfYearEpoch(at: number): string {
  const date = new Date(at);
  const day = Math.floor((at - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000) + 1;
  return `${date.getUTCFullYear()}-${String(day).padStart(3, "0")}T${date.toISOString().slice(11, 23)}`;
}

export function madeUpStationFile(options: { orbit?: MadeUpOrbit; days?: number; epoch?: (at: number) => string; created?: number } = {}): string {
  const orbit = options.orbit ?? madeUpOrbit;
  const epoch = options.epoch ?? dayOfYearEpoch;
  const steps = Math.round(((options.days ?? 15) * 86_400) / 240);
  const lines = ["CCSDS_OEM_VERS = 2.0", `CREATION_DATE  = ${epoch(options.created ?? orbit.start)}`, "ORIGINATOR     = MADE UP", "", "META_START", "OBJECT_NAME          = ISS", "OBJECT_ID            = 1998-067-A", "CENTER_NAME          = EARTH", "REF_FRAME            = EME2000", "TIME_SYSTEM          = UTC", `START_TIME           = ${epoch(orbit.start)}`, `STOP_TIME            = ${epoch(orbit.start + steps * 240_000)}`, "META_STOP", "", "COMMENT A made-up orbit, for tests only", "COMMENT"];
  for (let i = 0; i <= steps; i++) {
    const at = orbit.start + i * 240_000;
    const { place, speed } = madeUpPlace(orbit, at);
    lines.push(`${epoch(at)} ${place.map((one) => one.toFixed(6)).join(" ")} ${speed.map((one) => one.toFixed(9)).join(" ")}`);
  }
  return `${lines.join("\n")}\n`;
}
