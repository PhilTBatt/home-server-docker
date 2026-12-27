export type Picture = { data: Uint8ClampedArray; width: number; height: number };

export const framePath = "/api/benchcam/frame";
export const sessionHeader = "benchcam-session";
export const frameSendMs = 8_000;
export const mostFrameBytes = 400_000;
export const frameQualities: readonly number[] = [0.72, 0.5, 0.3];

export async function jpegOf(picture: Picture, qualities: readonly number[], mostBytes: number): Promise<Blob | null> {
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const pen = canvas.getContext("2d");
  if (pen === null) return null;
  pen.putImageData(new ImageData(new Uint8ClampedArray(picture.data), picture.width, picture.height), 0, 0);
  for (const quality of qualities) {
    const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality });
    if (jpeg.size <= mostBytes) return jpeg;
  }
  return null;
}

export async function sendFrame(picture: Picture, session: string): Promise<number> {
  try {
    const jpeg = await jpegOf(picture, frameQualities, mostFrameBytes);
    if (jpeg === null) return 413;
    const reply = await fetch(framePath, { method: "PUT", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(frameSendMs), headers: { "content-type": "image/jpeg", [sessionHeader]: session }, body: jpeg });
    return reply.status;
  } catch {
    return 0;
  }
}
