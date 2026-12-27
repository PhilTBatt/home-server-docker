import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";
import { join } from "node:path";

const openssl = (...words) => execFileSync("openssl", words, { stdio: ["ignore", "pipe", "ignore"] });

export function makeKeys(folder, name = "hub.home") {
  mkdirSync(folder, { recursive: true });
  const at = (file) => join(folder, file);
  const curve = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"];
  openssl("req", "-x509", ...curve, "-keyout", at("root.key"), "-out", at("root.pem"), "-days", "3650", "-subj", "/CN=Made-up root");
  const signed = (file, subject, by, days, more) => {
    writeFileSync(at(`${file}.ext`), more);
    openssl("req", "-new", ...curve, "-keyout", at(`${file}.key`), "-out", at(`${file}.csr`), "-subj", `/CN=${subject}`);
    openssl("x509", "-req", "-in", at(`${file}.csr`), "-CA", at(`${by}.pem`), "-CAkey", at(`${by}.key`), "-CAcreateserial", "-out", at(`${file}.pem`), "-days", days, "-extfile", at(`${file}.ext`));
  };
  signed("middle", "Made-up middle", "root", "7", "basicConstraints=critical,CA:true,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n");
  signed("leaf", name, "middle", "1", `subjectAltName=DNS:${name}\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n`);
  const read = (file) => readFileSync(at(file), "utf8");
  return { key: read("leaf.key"), cert: read("leaf.pem") + read("middle.pem"), root: read("root.pem").replace(/-----[^-]+-----|\s/g, "") };
}

export async function startFront({ keys, to, port, address = "127.0.0.1" }) {
  const sockets = new Set();
  const front = { asked: 0, tokens: new Set(), hang: false, status: 0, refuse: null, refused: 0, spoil: false, slowMs: 0, hellos: 0, resumed: 0 };
  const server = createServer({ key: keys.key, cert: keys.cert }, async (asked, answer) => {
    front.asked += 1;
    front.tokens.add(asked.headers.authorization);
    if (front.hang) return;
    if (front.slowMs > 0) await new Promise((done) => setTimeout(done, front.slowMs));
    if (front.refuse?.test(asked.url)) {
      front.refused += 1;
      answer.writeHead(503, { "content-length": 0 });
      return answer.end();
    }
    if (front.status !== 0) {
      answer.writeHead(front.status, { "content-length": 0 });
      return answer.end();
    }
    const on = request(`${to}${asked.url}`, { method: asked.method, headers: { ...asked.headers, host: "pretend" } }, (reply) => {
      const picture = reply.headers["content-type"] === "image/jpeg";
      if (picture && front.spoil) {
        const parts = [];
        reply.on("data", (part) => parts.push(part));
        reply.on("end", () => {
          const whole = Buffer.concat(parts);
          const half = whole.subarray(0, whole.length >> 1);
          answer.writeHead(200, { ...reply.headers, "content-length": half.length });
          answer.end(half);
        });
        return;
      }
      answer.writeHead(reply.statusCode, reply.headers);
      reply.pipe(answer);
    });
    on.on("error", () => answer.destroy());
    answer.on("close", () => on.destroy());
    asked.pipe(on);
  });
  server.on("secureConnection", (socket) => {
    front.hellos += 1;
    if (socket.isSessionReused()) front.resumed += 1;
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
  });
  server.on("tlsClientError", () => {});
  await new Promise((done) => server.listen(port, address, done));
  front.port = server.address().port;
  front.drop = () => sockets.forEach((socket) => socket.destroy());
  front.stop = () => {
    front.drop();
    return new Promise((done) => server.close(done));
  };
  return front;
}
