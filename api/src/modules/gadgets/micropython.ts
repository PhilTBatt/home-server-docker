import { createHash } from "node:crypto";

export type Chip = "rp2040" | "rp2350";
export type PythonFile = { name: string; board: string; sha256: string };
export const pythonHost = "https://micropython.org/resources/firmware/";
export const pythonWaitMs = 60_000;
export const mostPythonBytes = 4 * 1024 * 1024;
export const pythonFiles: Record<Chip, PythonFile> = {
  rp2040: { name: "RPI_PICO_W-20260824-v1.29.0.uf2", board: "Pico W", sha256: "f918c0a082c6daf53e27998b7f990ba5f065db2e298b21a34024532a20786794" },
  rp2350: { name: "RPI_PICO2_W-20260824-v1.29.0.uf2", board: "Pico 2 W", sha256: "c49c7ed93eb7eeaaa78436b17bd4329e5d4ccbaebc1e79503ad75e0a29c4530e" },
};
export const pythonWhys = {
  away: "The hub couldn't get MicroPython from micropython.org: try again in a minute",
  changed: "What micropython.org sent isn't the file the hub knows, so it wasn't used",
} as const;

export class PythonFailed extends Error {}

export const isChip = (value: unknown): value is Chip => value === "rp2040" || value === "rp2350";

export function createPython(fetcher: typeof fetch = fetch, files: Record<Chip, PythonFile> = pythonFiles) {
  const kept = new Map<Chip, Promise<Buffer>>();
  const get = async (chip: Chip): Promise<Buffer> => {
    const file = files[chip];
    const pieces: Uint8Array[] = [];
    try {
      const response = await fetcher(`${pythonHost}${file.name}`, { redirect: "error", signal: AbortSignal.timeout(pythonWaitMs) });
      if (!response.ok || response.body === null) throw new Error(`micropython.org replied ${response.status}`);
      let bytes = 0;
      for await (const piece of response.body) {
        bytes += piece.byteLength;
        if (bytes > mostPythonBytes) throw new Error("the file was too big");
        pieces.push(piece);
      }
    } catch {
      throw new PythonFailed(pythonWhys.away);
    }
    const whole = Buffer.concat(pieces);
    if (createHash("sha256").update(whole).digest("hex") !== file.sha256) throw new PythonFailed(pythonWhys.changed);
    return whole;
  };
  return {
    file: (chip: Chip): Promise<Buffer> => {
      const had = kept.get(chip);
      if (had !== undefined) return had;
      const asked = get(chip);
      kept.set(chip, asked);
      asked.then(() => setTimeout(() => kept.delete(chip), 600_000).unref(), () => kept.delete(chip));
      return asked;
    },
  };
}
