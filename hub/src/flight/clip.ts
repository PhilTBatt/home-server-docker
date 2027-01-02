import type { Clip, Source } from "./mp4.js";

export type Wanted = { from: number; to: number; each: number };
type Pen = OffscreenCanvasRenderingContext2D;

const waiting = 6;

export const upright = (clip: Clip): { width: number; height: number } => (clip.turned % 180 === 0 ? { width: clip.width, height: clip.height } : { width: clip.height, height: clip.width });

export function fitted(size: { width: number; height: number }, longest: number): { width: number; height: number } {
  const share = Math.min(1, longest / Math.max(size.width, size.height));
  return { width: Math.max(2, Math.round((size.width * share) / 2) * 2), height: Math.max(2, Math.round((size.height * share) / 2) * 2) };
}

export function kept(clip: Clip, each: number): number[] {
  const order = clip.samples.map((_, n) => n).sort((a, b) => clip.samples[a].seconds - clip.samples[b].seconds);
  const out: number[] = [];
  let last = -Infinity;
  for (const n of order) {
    if (clip.samples[n].seconds - last < each - 1e-4) continue;
    out.push(n);
    last = clip.samples[n].seconds;
  }
  return out;
}

export function startFor(clip: Clip, seconds: number): number {
  let best = 0;
  clip.samples.forEach((sample, n) => {
    if (sample.whole && sample.seconds <= seconds + 1e-4 && sample.seconds >= clip.samples[best].seconds) best = n;
  });
  return best;
}

export function drawUpright(pen: Pen, frame: CanvasImageSource, turned: Clip["turned"], width: number, height: number): void {
  pen.save();
  pen.translate(width / 2, height / 2);
  pen.rotate((turned * Math.PI) / 180);
  if (turned % 180 === 0) pen.drawImage(frame, -width / 2, -height / 2, width, height);
  else pen.drawImage(frame, -height / 2, -width / 2, height, width);
  pen.restore();
}

export const setupFor = (clip: Clip): VideoDecoderConfig => ({ codec: clip.codec, codedWidth: clip.width, codedHeight: clip.height, ...(clip.describes === null ? {} : { description: clip.describes as Uint8Array<ArrayBuffer> }) });

export async function canRead(clip: Clip): Promise<boolean> {
  if (typeof VideoDecoder !== "function") return false;
  return VideoDecoder.isConfigSupported(setupFor(clip)).then(
    (answer) => answer.supported === true,
    () => false,
  );
}

export async function readFrames(file: Source, clip: Clip, want: { from: number; to: number }, got: (frame: VideoFrame, seconds: number) => void, going: () => boolean): Promise<void> {
  let broke: unknown = null;
  const decoder = new VideoDecoder({
    output(frame) {
      try {
        const seconds = frame.timestamp / 1e6;
        if (broke === null && going() && seconds >= want.from - 1e-4 && seconds <= want.to + 1e-4) got(frame, seconds);
      } catch (error) {
        broke = error;
      } finally {
        frame.close();
      }
    },
    error(error) {
      broke = error;
    },
  });
  try {
    decoder.configure(setupFor(clip));
    for (let n = startFor(clip, want.from), past = 0; n < clip.samples.length && going() && broke === null; n += 1) {
      const sample = clip.samples[n];
      if (sample.seconds > want.to) {
        past += 1;
        if (past > 16) break;
      }
      while (decoder.decodeQueueSize > waiting && broke === null) await new Promise((done) => setTimeout(done, 2));
      if (broke !== null) break;
      const data = await file.slice(sample.at, sample.at + sample.size).arrayBuffer();
      decoder.decode(new EncodedVideoChunk({ type: sample.whole ? "key" : "delta", timestamp: Math.round(sample.seconds * 1e6), data }));
    }
    if (broke === null && going()) await decoder.flush();
  } finally {
    if (decoder.state !== "closed") decoder.close();
  }
  if (broke !== null) throw broke;
}

export function greyOf(pixels: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(pixels.length >> 2);
  for (let n = 0, at = 0; n < out.length; n += 1, at += 4) out[n] = (pixels[at] * 77 + pixels[at + 1] * 150 + pixels[at + 2] * 29) >> 8;
  return out;
}
