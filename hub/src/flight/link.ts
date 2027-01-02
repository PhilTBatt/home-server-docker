import type { Film } from "./film.js";
import type { Track } from "./follow.js";
import type { ClipWhy } from "./mp4.js";

export type Found = { width: number; height: number; fps: number; filmed: number | null; times: number[]; sheets: number[][]; tracks: Track[] };
export type Why = ClipWhy | "cant" | "long" | "broke";
export type ToFlightWorker =
  | { kind: "open"; file: Blob }
  | { kind: "still"; id: number; frame: number }
  | { kind: "film"; id: number; frames: number[]; marks: [number, number, number][]; release: number };
export type FromFlightWorker =
  | { kind: "share"; share: number }
  | { kind: "found"; found: Found }
  | { kind: "failed"; why: Why }
  | { kind: "still"; id: number; picture: ImageBitmap | null }
  | { kind: "film"; id: number; film: Film | null };

export type WorkerLike = { postMessage(message: ToFlightWorker): void; terminate(): void; onmessage: ((event: { data: FromFlightWorker }) => void) | null; onerror: ((event: unknown) => void) | null };
export const openWorker = (): WorkerLike => new Worker(new URL("./flight-worker.js", import.meta.url), { type: "module" }) as unknown as WorkerLike;

export type Reader = ReturnType<typeof createReader>;

export function createReader(open: () => WorkerLike = openWorker) {
  let worker: WorkerLike | null = null;
  let next = 1;
  let reading: ((out: Found | { why: Why | "cancelled" }) => void) | null = null;
  const asked = new Map<number, (out: never) => void>();

  const settle = (why: Why | "cancelled"): void => {
    const was = reading;
    reading = null;
    was?.({ why });
    const left = [...asked.values()];
    asked.clear();
    for (const done of left) done(null as never);
  };
  const close = (why: Why | "cancelled" = "cancelled"): void => {
    worker?.terminate();
    worker = null;
    settle(why);
  };
  const ask = <T>(make: (id: number) => ToFlightWorker): Promise<T | null> => {
    if (worker === null) return Promise.resolve(null);
    const id = next++;
    return new Promise((done) => {
      asked.set(id, done as (out: never) => void);
      worker?.postMessage(make(id));
    });
  };

  return {
    read(file: Blob, tell: (share: number) => void): Promise<Found | { why: Why | "cancelled" }> {
      close();
      return new Promise((done) => {
        reading = done;
        try {
          const mine = open();
          worker = mine;
          mine.onmessage = ({ data }) => {
            if (worker !== mine) return;
            if (data.kind === "share") tell(data.share);
            else if (data.kind === "found") {
              const was = reading;
              reading = null;
              was?.(data.found);
            } else if (data.kind === "failed") close(data.why);
            else {
              const answer = asked.get(data.id);
              asked.delete(data.id);
              answer?.((data.kind === "still" ? data.picture : data.film) as never);
            }
          };
          mine.onerror = () => {
            if (worker === mine) close("broke");
          };
          mine.postMessage({ kind: "open", file });
        } catch {
          close("broke");
        }
      });
    },
    still: (frame: number): Promise<ImageBitmap | null> => ask((id) => ({ kind: "still", id, frame })),
    film: (frames: number[], marks: [number, number, number][], release: number): Promise<Film | null> => ask((id) => ({ kind: "film", id, frames, marks, release })),
    close: () => close(),
  };
}
