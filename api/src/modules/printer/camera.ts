export const cameraPort = 6000;
export const loginBytes = 80;
export const headerBytes = 16;
export const nameBytes = 32;
export const loginPayloadBytes = 0x40;
export const loginKind = 0x3000;
export const mostFrameBytes = 2 * 1024 * 1024;
export const jpegStart = [0xff, 0xd8] as const;
export const jpegEnd = [0xff, 0xd9] as const;
export const frameTooBig = "a camera picture was too big";
export const frameEmpty = "a camera picture had no length";
export const notJpeg = "the camera sent something that isn't a picture";

export type Framed = { frames: Buffer[]; problem: string | null };
export type FrameReader = { push(chunk: Uint8Array): Framed; waiting(): number };

export function loginPacket(user: string, accessCode: string): Buffer | null {
  const name = Buffer.from(user, "ascii");
  const code = Buffer.from(accessCode, "ascii");
  if (name.length === 0 || name.length > nameBytes || code.length === 0 || code.length > nameBytes) return null;
  const packet = Buffer.alloc(loginBytes);
  packet.writeUInt32LE(loginPayloadBytes, 0);
  packet.writeUInt32LE(loginKind, 4);
  packet.writeUInt32LE(0, 8);
  packet.writeUInt32LE(0, 12);
  name.copy(packet, headerBytes);
  code.copy(packet, headerBytes + nameBytes);
  return packet;
}

export function readLogin(packet: Uint8Array): { user: string; accessCode: string } | null {
  if (packet.length !== loginBytes) return null;
  const bytes = Buffer.from(packet.buffer, packet.byteOffset, packet.length);
  if (bytes.readUInt32LE(0) !== loginPayloadBytes || bytes.readUInt32LE(4) !== loginKind || bytes.readUInt32LE(8) !== 0 || bytes.readUInt32LE(12) !== 0) return null;
  const words = (from: number) => {
    const field = bytes.subarray(from, from + nameBytes);
    const end = field.indexOf(0);
    const text = field.subarray(0, end === -1 ? nameBytes : end);
    return field.subarray(text.length).every((byte) => byte === 0) ? text.toString("ascii") : null;
  };
  const user = words(headerBytes);
  const accessCode = words(headerBytes + nameBytes);
  return user === null || accessCode === null ? null : { user, accessCode };
}

export function frameHeader(length: number): Buffer {
  const header = Buffer.alloc(headerBytes);
  header.writeUInt32LE(length, 0);
  header.writeUInt32LE(0, 4);
  header.writeUInt32LE(1, 8);
  header.writeUInt32LE(0, 12);
  return header;
}

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === jpegStart[0] && bytes[1] === jpegStart[1] && bytes[bytes.length - 2] === jpegEnd[0] && bytes[bytes.length - 1] === jpegEnd[1];
}

export function createFrameReader(most: number = mostFrameBytes): FrameReader {
  const header = Buffer.alloc(headerBytes);
  let headerHas = 0;
  let frame: Buffer | null = null;
  let frameHas = 0;
  let broken: string | null = null;

  return {
    waiting: () => headerHas + frameHas,
    push(chunk) {
      const frames: Buffer[] = [];
      if (broken !== null) return { frames, problem: broken };
      let at = 0;
      while (at < chunk.length) {
        if (frame === null) {
          const take = Math.min(headerBytes - headerHas, chunk.length - at);
          header.set(chunk.subarray(at, at + take), headerHas);
          headerHas += take;
          at += take;
          if (headerHas < headerBytes) break;
          const length = header.readUInt32LE(0);
          if (length === 0) broken = frameEmpty;
          else if (length > most) broken = frameTooBig;
          if (broken !== null) return { frames, problem: broken };
          frame = Buffer.alloc(length);
          frameHas = 0;
          headerHas = 0;
          continue;
        }
        const take = Math.min(frame.length - frameHas, chunk.length - at);
        frame.set(chunk.subarray(at, at + take), frameHas);
        frameHas += take;
        at += take;
        if (frame[0] !== jpegStart[0] || (frameHas >= 2 && frame[1] !== jpegStart[1])) broken = notJpeg;
        if (broken === null && frameHas === frame.length && !isJpeg(frame)) broken = notJpeg;
        if (broken !== null) {
          frame = null;
          frameHas = 0;
          return { frames, problem: broken };
        }
        if (frameHas === frame.length) {
          frames.push(frame);
          frame = null;
          frameHas = 0;
        }
      }
      return { frames, problem: null };
    },
  };
}
