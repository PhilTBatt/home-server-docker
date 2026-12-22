import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

export type MadeCertificate = { key: string; cert: string; der: Buffer; fingerprint: string };

function der(tag: number, ...parts: Uint8Array[]): Buffer {
  const body = Buffer.concat(parts);
  if (body.length < 128) return Buffer.concat([Buffer.from([tag, body.length]), body]);
  const size: number[] = [];
  for (let left = body.length; left > 0; left = Math.floor(left / 256)) size.unshift(left % 256);
  return Buffer.concat([Buffer.from([tag, 0x80 | size.length, ...size]), body]);
}

function name(commonName: string): Buffer {
  return der(0x30, der(0x31, der(0x30, der(0x06, Buffer.from([0x55, 0x04, 0x03])), der(0x0c, Buffer.from(commonName, "utf8")))));
}

function time(at: Date): Buffer {
  const stamp = at.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return at.getUTCFullYear() < 2050 ? der(0x17, Buffer.from(`${stamp.slice(2)}Z`)) : der(0x18, Buffer.from(`${stamp}Z`));
}

export function fingerprintOf(raw: Uint8Array): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function keyHashOf(spki: Uint8Array): string {
  return createHash("sha256").update(spki).digest("base64");
}

export function makeCertificate(commonName: string, from: Date = new Date(Date.now() - 86_400_000), days = 3650): MadeCertificate {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const algorithm = der(0x30, der(0x06, Buffer.from([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])));
  const serial = randomBytes(8);
  serial[0] = (serial[0] & 0x7f) | 0x01;
  const subject = name(commonName);
  const body = der(0x30, der(0x02, serial), algorithm, subject, der(0x30, time(from), time(new Date(from.getTime() + days * 86_400_000))), subject, publicKey.export({ type: "spki", format: "der" }));
  const signature = sign("sha256", body, privateKey);
  const whole = der(0x30, body, algorithm, der(0x03, Buffer.from([0]), signature));
  const pem = `-----BEGIN CERTIFICATE-----\n${whole.toString("base64").replace(/(.{64})/g, "$1\n").trimEnd()}\n-----END CERTIFICATE-----\n`;
  return { key: privateKey.export({ type: "pkcs8", format: "pem" }) as string, cert: pem, der: whole, fingerprint: fingerprintOf(whole) };
}
