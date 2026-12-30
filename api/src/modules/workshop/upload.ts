import { Readable } from "node:stream";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { FileRefused, isFileName, type FileStore, type StoredFile } from "./files.js";

export const uploadType = "application/octet-stream";
export const uploadWanted = { error: "Send the file's bytes as application/octet-stream" };
export const uploadName = { error: "That isn't a name a file can be saved under" };
export const uploadCut = { error: "The file stopped arriving before its end, so nothing was saved" };
export const uploadNotSaved = { error: "The file couldn't be saved under that name" };
export const uploadFailed = { error: "The hub couldn't save that file" };

export type Uploaded = { file: StoredFile } | { refused: 400 | 409 | 413 | 415 | 500; body: { error: string } };
export type UploadRoute = {
  url: string;
  store: FileStore;
  mostBytes: number;
  name(request: FastifyRequest): string | null;
  refused(request: FastifyRequest, reply: FastifyReply): boolean | Promise<boolean>;
  keep?(): ReadonlySet<string>;
  done(request: FastifyRequest, reply: FastifyReply, file: StoredFile): unknown;
};

export function uploadTooBig(mostBytes: number): { error: string } {
  return { error: `Send at most ${mostBytes} bytes` };
}

export function takesUploads(app: FastifyInstance): void {
  app.addContentTypeParser(uploadType, (_request, payload, done) => done(null, payload));
}

async function* counted(body: Readable, mostBytes: number): AsyncGenerator<Buffer> {
  let bytes = 0;
  for await (const piece of body.iterator({ destroyOnReturn: false })) {
    const part = Buffer.isBuffer(piece) ? piece : Buffer.from(piece as Uint8Array);
    bytes += part.length;
    if (bytes > mostBytes) throw new FileRefused("big", "more bytes arrived than one upload may hold");
    yield part;
  }
}

export async function takeUpload(request: FastifyRequest, store: FileStore, name: string | null, mostBytes: number, keep?: ReadonlySet<string>): Promise<Uploaded> {
  const body: unknown = request.body;
  if (!(body instanceof Readable)) return { refused: 415, body: uploadWanted };
  if (name === null || !isFileName(name)) return { refused: 400, body: uploadName };
  const said = request.headers["content-length"];
  if (said !== undefined && (!/^\d{1,15}$/.test(said) || Number(said) > mostBytes)) return { refused: 413, body: uploadTooBig(mostBytes) };
  try {
    return { file: await store.put(name, counted(body, mostBytes), keep) };
  } catch (error) {
    if (error instanceof FileRefused) return error.why === "big" ? { refused: 413, body: uploadTooBig(mostBytes) } : error.why === "name" ? { refused: 400, body: uploadName } : { refused: 409, body: uploadNotSaved };
    if (request.raw.aborted || (body.destroyed && !body.readableEnded) || ["ECONNRESET", "ERR_STREAM_PREMATURE_CLOSE"].includes(String((error as NodeJS.ErrnoException).code))) return { refused: 400, body: uploadCut };
    request.log.error({ upload: { code: (error as NodeJS.ErrnoException).code ?? "none" } }, "an upload couldn't be saved");
    return { refused: 500, body: uploadFailed };
  }
}

export function uploadRoute(app: FastifyInstance, route: UploadRoute): void {
  if (!Number.isSafeInteger(route.mostBytes) || route.mostBytes < 1) throw new Error("an upload's limit is a whole number of bytes, 1 or more");
  if (!app.hasContentTypeParser(uploadType)) takesUploads(app);
  app.post(route.url, async (request, reply) => {
    if (await route.refused(request, reply)) return reply;
    const taken = await takeUpload(request, route.store, route.name(request), route.mostBytes, route.keep?.());
    if ("refused" in taken) return reply.code(taken.refused).header("connection", "close").send(taken.body);
    return route.done(request, reply, taken.file);
  });
}
