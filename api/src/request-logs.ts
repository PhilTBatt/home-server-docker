export type QuietLogger = { serializers: { req: (request: { method?: unknown; url?: unknown }) => { method: string; path: string }; res: (reply: { statusCode?: unknown }) => { statusCode: number | undefined } } };

export function pathOf(url: unknown): string {
  return typeof url === "string" ? url.split(/[?#]/)[0] : "";
}

export const quietLogger: QuietLogger = {
  serializers: {
    req: (request) => ({ method: typeof request.method === "string" ? request.method : "", path: pathOf(request.url) }),
    res: (reply) => ({ statusCode: typeof reply.statusCode === "number" ? reply.statusCode : undefined }),
  },
};

export function loggerOf(quiet: boolean): true | QuietLogger {
  return quiet ? quietLogger : true;
}
