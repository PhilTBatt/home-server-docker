import { createServer, request as forward } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".wasm": "application/wasm" };

export async function servePages({ root, policy, hubFile, apiPort }) {
  const state = { apiPort, away: false, shut: false, asks: 0, errors: {} };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://week.invalid");
    if (state.away) return void request.socket.destroy();
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      state.asks += 1;
      const path = `${url.pathname.slice(4) || "/"}${url.search}`;
      const headers = { ...request.headers, "x-forwarded-proto": "http", "x-forwarded-for": "192.168.1.101" };
      delete headers.host;
      const up = forward({ host: "127.0.0.1", port: state.apiPort, method: request.method, path, headers }, (answer) => {
        if ((answer.statusCode ?? 0) >= 500 && !(answer.statusCode === 502 && state.shut)) state.errors[`${request.method} ${url.pathname} ${answer.statusCode}`] = (state.errors[`${request.method} ${url.pathname} ${answer.statusCode}`] ?? 0) + 1;
        response.writeHead(answer.statusCode ?? 502, { ...policy.headers, ...answer.headers });
        answer.pipe(response);
      });
      up.on("error", () => {
        if (response.headersSent) return void response.destroy();
        response.writeHead(502);
        response.end();
      });
      response.on("close", () => up.destroy());
      request.pipe(up);
      return;
    }
    void hubFile(root, url.pathname, policy.hidden).then(async (file) => {
      if (file === null) {
        response.writeHead(404, policy.headers);
        return void response.end();
      }
      const body = await readFile(file);
      response.writeHead(200, { ...policy.headers, "content-type": types[extname(file).toLowerCase()] ?? "application/octet-stream" });
      response.end(body);
    }).catch(() => response.destroy());
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { state, origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => (server.closeAllConnections(), server.close(done))) };
}
