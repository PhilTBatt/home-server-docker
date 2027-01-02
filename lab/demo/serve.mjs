import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".wasm": "application/wasm" };

export function headersFrom(text) {
  const rules = text.split(/\n(?=\/)/).map((block) => {
    const [path, ...lines] = block.split("\n").filter((line) => line.trim() !== "");
    return { path, headers: lines.map((line) => [line.slice(0, line.indexOf(":")).trim().toLowerCase(), line.slice(line.indexOf(":") + 1).trim()]) };
  });
  return (path) => Object.fromEntries(rules.filter((rule) => (rule.path.endsWith("*") ? path.startsWith(rule.path.slice(0, -1)) : path === rule.path)).flatMap((rule) => rule.headers));
}

export async function serveSite(root, port = 0) {
  const ownHeaders = headersFrom(readFileSync(join(root, "_headers"), "utf8"));
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://demo.invalid").pathname);
    const look = (name) => {
      const file = resolve(join(root, name));
      const facts = file.startsWith(resolve(root) + sep) ? statSync(file, { throwIfNoEntry: false }) : undefined;
      return facts?.isFile() ? { file, facts } : undefined;
    };
    const given = path.endsWith("/") ? look(`${path}index.html`) : (look(path) ?? look(`${path}.html`));
    if (given !== undefined && path.endsWith(".html")) return void response.writeHead(308, { location: path.replace(/(?:(?<=\/)index)?\.html$/, "") }).end();
    const { file, facts } = given ?? look("404.html") ?? {};
    if (file === undefined) return void response.writeHead(404).end();
    response.writeHead(given === undefined ? 404 : 200, { "content-type": types[extname(file)] ?? "application/octet-stream", "content-length": facts.size, ...ownHeaders(path) });
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  return { origin: `http://localhost:${server.address().port}`, close: () => new Promise((done) => (server.closeAllConnections(), server.close(done))) };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { origin } = await serveSite(join(dirname(fileURLToPath(import.meta.url)), "out"), Number(process.argv[2] ?? 8095));
  process.stdout.write(`The demo is at ${origin} until you press Ctrl+C\n`);
}
