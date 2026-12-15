import { createHash, timingSafeEqual } from "node:crypto";

export function isAuthorized(token: string, apiToken: string): boolean {
  if (apiToken === "") {
    return false;
  }
  const given = createHash("sha256").update(token).digest();
  const expected = createHash("sha256").update(apiToken).digest();
  return timingSafeEqual(given, expected);
}

export function tokenFromHeader(header: string | undefined): string | undefined {
  if (header === undefined) return undefined; 

  return header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
}