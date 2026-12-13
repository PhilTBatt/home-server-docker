type Asked = { method?: unknown; url?: unknown; headers?: Record<string, unknown>; host?: unknown; ip?: unknown; socket?: { remotePort?: unknown } | null; routeOptions?: { logLevel?: unknown } };

export type QuietLogger = { serializers: { req: (request: Asked) => Record<string, unknown>; res?: (reply: { statusCode?: unknown }) => { statusCode: number | undefined } } };

export function pathOf(url: unknown): string {
  return typeof url === "string" ? url.split(/[?#]/)[0] : "";
}

export const quietLogger: QuietLogger = {
  serializers: {
    req: (request) => ({ method: typeof request.method === "string" ? request.method : "", path: pathOf(request.url) }),
    res: (reply) => ({ statusCode: typeof reply.statusCode === "number" ? reply.statusCode : undefined }),
  },
};

export const aboveInfo: readonly unknown[] = ["warn", "error", "fatal", "silent"];

export const plainLogger: QuietLogger = {
  serializers: {
    req: (request) => ({
      method: request.method,
      url: aboveInfo.includes(request.routeOptions?.logLevel) ? pathOf(request.url) : request.url,
      version: request.headers?.["accept-version"],
      host: request.host,
      remoteAddress: request.ip,
      remotePort: request.socket ? request.socket.remotePort : undefined,
    }),
  },
};

export function loggerOf(quiet: boolean): QuietLogger {
  return quiet ? quietLogger : plainLogger;
}
