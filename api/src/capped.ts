export class ReplyTooBig extends Error {
  constructor(most: number) {
    super(`the reply was over ${most >= 1024 * 1024 ? `${Math.round(most / 1024 / 1024)} MB` : `${Math.ceil(most / 1024)} KB`}, so it wasn't read`);
    this.name = "ReplyTooBig";
  }
}

export async function cappedText(response: Response, most: number): Promise<string> {
  const stated = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(stated) && stated > most) {
    await response.body?.cancel().catch(() => {});
    throw new ReplyTooBig(most);
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > most) {
      await reader.cancel().catch(() => {});
      throw new ReplyTooBig(most);
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

export async function cappedJson(response: Response, most: number): Promise<unknown> {
  return JSON.parse(await cappedText(response, most)) as unknown;
}
