export type Fix = { at: number; lat: number; lon: number; acc: number; alt?: number; vel?: number; bear?: number };
export type Taken = { fixes: Fix[]; ignored: number };

export const mostFixes = 500;
export const mostAccuracy = 5_000;
export const aheadMs = 5 * 60_000;

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function rounded(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

export function readFix(value: unknown): Fix | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (body._type !== undefined && body._type !== "location") return null;
  const { lat, lon, acc, tst, alt, vel, bear } = body;
  if (!finite(lat) || !finite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (!finite(acc) || acc < 0 || acc > mostAccuracy) return null;
  if (!finite(tst) || !Number.isSafeInteger(tst) || tst <= 0 || tst > 1e11) return null;
  const fix: Fix = { at: tst * 1000, lat: rounded(lat, 6), lon: rounded(lon, 6), acc: Math.round(acc) };
  if (finite(alt) && Math.abs(alt) <= 20_000) fix.alt = Math.round(alt);
  if (finite(vel) && vel >= 0 && vel <= 400) fix.vel = rounded(vel, 1);
  if (finite(bear) && bear >= 0 && bear <= 360) fix.bear = rounded(bear, 1);
  return fix;
}

export function takeFixes(body: unknown, now: number, oldest: number): Taken | null {
  const list = Array.isArray(body) ? body : [body];
  if (list.length > mostFixes) return null;
  if (!Array.isArray(body) && (typeof body !== "object" || body === null)) return null;
  const fixes: Fix[] = [];
  let ignored = 0;
  for (const one of list) {
    const fix = readFix(one);
    if (fix === null || fix.at > now + aheadMs || fix.at < oldest) ignored++;
    else fixes.push(fix);
  }
  fixes.sort((a, b) => a.at - b.at);
  return { fixes, ignored };
}

export function metresBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLon = (b.lon - a.lon) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
