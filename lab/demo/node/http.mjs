import { Buffer } from "./buffer.mjs";
import { EventEmitter } from "./events.mjs";
import { Readable, Writable } from "./stream.mjs";

export const STATUS_CODES = { 100: "Continue", 101: "Switching Protocols", 200: "OK", 201: "Created", 202: "Accepted", 204: "No Content", 206: "Partial Content", 301: "Moved Permanently", 302: "Found", 303: "See Other", 304: "Not Modified", 307: "Temporary Redirect", 308: "Permanent Redirect", 400: "Bad Request", 401: "Unauthorized", 402: "Payment Required", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 406: "Not Acceptable", 408: "Request Timeout", 409: "Conflict", 410: "Gone", 411: "Length Required", 412: "Precondition Failed", 413: "Payload Too Large", 414: "URI Too Long", 415: "Unsupported Media Type", 416: "Range Not Satisfiable", 417: "Expectation Failed", 418: "I'm a Teapot", 421: "Misdirected Request", 422: "Unprocessable Entity", 423: "Locked", 424: "Failed Dependency", 425: "Too Early", 426: "Upgrade Required", 428: "Precondition Required", 429: "Too Many Requests", 431: "Request Header Fields Too Large", 451: "Unavailable For Legal Reasons", 500: "Internal Server Error", 501: "Not Implemented", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout", 505: "HTTP Version Not Supported", 507: "Insufficient Storage", 511: "Network Authentication Required" };
export const METHODS = ["ACL", "BIND", "CHECKOUT", "CONNECT", "COPY", "DELETE", "GET", "HEAD", "LINK", "LOCK", "M-SEARCH", "MERGE", "MKACTIVITY", "MKCALENDAR", "MKCOL", "MOVE", "NOTIFY", "OPTIONS", "PATCH", "POST", "PROPFIND", "PROPPATCH", "PURGE", "PUT", "QUERY", "REBIND", "REPORT", "SEARCH", "SOURCE", "SUBSCRIBE", "TRACE", "UNBIND", "UNLINK", "UNLOCK", "UNSUBSCRIBE"];

class Socket extends EventEmitter {
  constructor(from) {
    super();
    Object.assign(this, { remoteAddress: from, remotePort: 40000, localPort: 3000, encrypted: false, destroyed: false, writable: true, readable: true });
  }
  setTimeout() {
    return this;
  }
  setKeepAlive() {
    return this;
  }
  setNoDelay() {
    return this;
  }
  destroy() {
    this.destroyed = true;
    return this;
  }
}
export class IncomingMessage extends Readable {
  constructor({ method, url, headers, body, from }) {
    super({ read() {} });
    const socket = new Socket(from);
    Object.assign(this, { method, url, headers, rawHeaders: Object.entries(headers).flat(), httpVersion: "1.1", httpVersionMajor: 1, httpVersionMinor: 1, socket, connection: socket, aborted: false, complete: true, trailers: {} });
    if (body !== null && body.length > 0) this.push(Buffer.over(body));
    this.push(null);
  }
  setTimeout() {
    return this;
  }
}
export class ServerResponse extends Writable {
  constructor(request) {
    super();
    Object.assign(this, { req: request, socket: request.socket, connection: request.socket, statusCode: 200, statusMessage: undefined, headersSent: false, finished: false, sendDate: true, kept: new Map(), to: null, queueing: [] });
  }
  setHeader(name, value) {
    if (this.headersSent) throw Object.assign(new Error("Cannot set headers after they are sent to the client"), { code: "ERR_HTTP_HEADERS_SENT" });
    this.kept.set(String(name).toLowerCase(), value);
    return this;
  }
  appendHeader(name, value) {
    const old = this.getHeader(name);
    return this.setHeader(name, old === undefined ? value : [old, value].flat());
  }
  getHeader(name) {
    return this.kept.get(String(name).toLowerCase());
  }
  getHeaderNames() {
    return [...this.kept.keys()];
  }
  getHeaders() {
    return Object.fromEntries(this.kept);
  }
  hasHeader(name) {
    return this.kept.has(String(name).toLowerCase());
  }
  removeHeader(name) {
    this.kept.delete(String(name).toLowerCase());
  }
  writeHead(status, words, headers) {
    const more = typeof words === "string" ? headers : words;
    this.statusCode = status;
    for (const [name, value] of Object.entries(more ?? {})) this.setHeader(name, value);
    this.flushHeaders();
    return this;
  }
  flushHeaders() {
    if (this.headersSent) return;
    this.headersSent = true;
    this.tell({ head: { status: this.statusCode, headers: [...this.kept].flatMap(([name, value]) => [value].flat().map((one) => [name, String(one)])) } });
  }
  writeContinue() {}
  writeEarlyHints() {}
  setTimeout() {
    return this;
  }
  tell(message) {
    if (this.to === null) this.queueing.push(message);
    else this.to(message);
  }
  sendTo(to) {
    this.to = to;
    for (const message of this.queueing.splice(0)) to(message);
  }
  _write(piece, _, done) {
    this.flushHeaders();
    if (this.req.method !== "HEAD") this.tell({ piece });
    done();
  }
  _final(done) {
    this.flushHeaders();
    this.finished = true;
    this.tell({ end: true });
    done();
  }
  _destroy(error, done) {
    if (!this.writableFinished) this.tell({ cut: true });
    done(error);
  }
}
export const servers = [];
export class Server extends EventEmitter {
  constructor(options, run) {
    super();
    const handler = typeof options === "function" ? options : run;
    if (handler !== undefined) this.on("request", handler);
    this.listening = false;
  }
  listen(...args) {
    const done = args.find((one) => typeof one === "function");
    if (done !== undefined) this.once("listening", done);
    this.listening = true;
    servers.push(this);
    queueMicrotask(() => this.emit("listening"));
    return this;
  }
  address() {
    return { address: "127.0.0.1", family: "IPv4", port: 3000 };
  }
  close(done) {
    this.listening = false;
    servers.splice(servers.indexOf(this), 1);
    queueMicrotask(() => {
      this.emit("close");
      done?.();
    });
    return this;
  }
  closeAllConnections() {}
  closeIdleConnections() {}
  setTimeout() {
    return this;
  }
  ref() {
    return this;
  }
  unref() {
    return this;
  }
}
export function ask(server, asked, to) {
  const request = new IncomingMessage(asked);
  const response = new ServerResponse(request);
  response.sendTo(to);
  server.emit("request", request, response);
  return () => {
    if (response.writableFinished) return;
    request.aborted = true;
    request.emit("aborted");
    request.destroy();
    response.destroy();
  };
}
export const createServer = (options, run) => new Server(options, run);
const refused = () => {
  const made = new Writable({ write: (_, __, done) => done() });
  made.setTimeout = () => made;
  queueMicrotask(() => made.destroy(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED", syscall: "connect" })));
  return made;
};
export const request = refused;
export const get = refused;
export class Agent {}
export const globalAgent = new Agent();
export const maxHeaderSize = 16384;
export default { STATUS_CODES, METHODS, IncomingMessage, ServerResponse, Server, createServer, request, get, Agent, globalAgent, maxHeaderSize };
