const frameMs = 500;
const later = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));

export function nextFrame(video: HTMLVideoElement): Promise<void> {
  if (typeof video.requestVideoFrameCallback !== "function") return later(60);
  return Promise.race([new Promise<void>((done) => video.requestVideoFrameCallback(() => done())), later(frameMs)]);
}
