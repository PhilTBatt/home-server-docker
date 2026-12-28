export function wav(ms = 1000, more: { rate?: number; channels?: number; bits?: number; format?: number; fill?: number } = {}): Buffer {
  const rate = more.rate ?? 24_000;
  const bytes = Math.round((rate * ms) / 1000) * 2;
  const sound = Buffer.alloc(44 + bytes, more.fill ?? 1);
  sound.write("RIFF", 0, "latin1");
  sound.writeUInt32LE(36 + bytes, 4);
  sound.write("WAVEfmt ", 8, "latin1");
  sound.writeUInt32LE(16, 16);
  sound.writeUInt16LE(more.format ?? 1, 20);
  sound.writeUInt16LE(more.channels ?? 1, 22);
  sound.writeUInt32LE(rate, 24);
  sound.writeUInt32LE(rate * 2, 28);
  sound.writeUInt16LE(2, 32);
  sound.writeUInt16LE(more.bits ?? 16, 34);
  sound.write("data", 36, "latin1");
  sound.writeUInt32LE(bytes, 40);
  return sound;
}

export const madeUpLines = { demo: { first: "Example ready-made one.", second: "Example ready-made two.", quiet: "" } } as const;
