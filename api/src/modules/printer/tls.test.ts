import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import tls from "node:tls";
import { fingerprintOf, keyHashOf, makeCertificate, type MadeCertificate } from "./cert.js";
import type { WireEvents } from "./mqtt.js";
import { certificateChanged, createPin, keyPattern, noCertificate, notReached, openPinned, pinNotSaved, pinUnreadable, readPin, readPinKey, repin, tookTooLong, type Opened, type SecureSocket } from "./tls.js";

const name = "03919ZTESTSERIAL";

const leftOpen: (() => void)[] = [];
after(() => {
  for (const close of leftOpen) close();
});

type Server = { port: number; got: Buffer[]; sockets: number; close(): Promise<void>; drop(): void };

async function serve(made: MadeCertificate, greet = false): Promise<Server> {
  const got: Buffer[] = [];
  const open = new Set<tls.TLSSocket>();
  const facts = { sockets: 0 };
  const server = tls.createServer({ key: made.key, cert: made.cert }, (socket) => {
    facts.sockets += 1;
    open.add(socket);
    socket.on("error", () => undefined);
    socket.on("close", () => open.delete(socket));
    socket.on("data", (chunk: Buffer) => {
      got.push(chunk);
      socket.write(Buffer.concat([Buffer.from("echo:"), chunk]));
    });
    if (greet) socket.write("hello");
  });
  server.on("tlsClientError", () => undefined);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  leftOpen.push(() => {
    for (const socket of open) socket.destroy();
    server.close();
  });
  return {
    port: (server.address() as net.AddressInfo).port,
    got,
    get sockets() {
      return facts.sockets;
    },
    drop: () => {
      for (const socket of open) socket.destroy();
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of open) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

function keyOf(made: MadeCertificate): string {
  return keyHashOf(new X509Certificate(made.cert).publicKey.export({ type: "spki", format: "der" }));
}

type Heard = { data: Buffer[]; closed: number; events: WireEvents };

function listener(): Heard {
  const heard: Heard = { data: [], closed: 0, events: { data: (chunk) => void heard.data.push(chunk), closed: () => void (heard.closed += 1) } };
  return heard;
}

async function folder(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), "printer-pin-")), "printer", "certificate.json");
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 200 && !check(); tries++) await wait(10);
  assert.equal(check(), true);
}

function wire(opened: Opened) {
  assert.equal(opened.ok, true);
  return opened as Extract<Opened, { ok: true }>;
}

test("a certificate made for the stand-in is a real one: named, dated, signed by its own key", () => {
  const made = makeCertificate(name);
  const read = new X509Certificate(made.cert);
  assert.equal(read.subject, `CN=${name}`);
  assert.equal(read.issuer, `CN=${name}`);
  assert.equal(read.verify(read.publicKey), true);
  assert.equal(read.fingerprint256.replaceAll(":", "").toLowerCase(), made.fingerprint);
  assert.equal(fingerprintOf(read.raw), made.fingerprint);
  assert.equal(Date.parse(read.validFrom) < Date.now() && Date.parse(read.validTo) > Date.now() + 365 * 86_400_000, true);
  assert.notEqual(makeCertificate(name).fingerprint, made.fingerprint);
  assert.equal(new X509Certificate(makeCertificate(name, new Date("2055-01-01T00:00:00Z"), 10).cert).validTo.includes("2055"), true);
});

test("the first connection trusts the certificate it's shown and keeps its SHA-256 in a file only the hub can read", async () => {
  const made = makeCertificate(name);
  const server = await serve(made);
  const file = await folder();
  const heard = listener();
  const opened = wire(await openPinned({ host: "127.0.0.1", port: server.port, pin: createPin(file, () => Date.parse("2026-12-30T10:00:00Z")), events: heard.events, expectName: name }));
  assert.deepEqual([opened.first, opened.named], [true, true]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { v: 1, sha256: made.fingerprint, at: "2026-12-30T10:00:00.000Z", key: keyOf(made) });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(server.got.length, 0);
  opened.wire.write(Buffer.from("ping"));
  await until(() => Buffer.concat(heard.data).toString() === "echo:ping");
  assert.equal(Buffer.concat(server.got).toString(), "ping");
  opened.wire.close();
  await until(() => heard.closed === 1);
  opened.wire.close();
  opened.wire.write(Buffer.from("late"));
  await wait(30);
  assert.equal(heard.closed, 1);
  await server.close();
});

test("the same certificate is taken again, and the printer hanging up is told once", async () => {
  const made = makeCertificate(name);
  const server = await serve(made);
  const file = await folder();
  wire(await openPinned({ host: "127.0.0.1", port: server.port, pin: createPin(file), events: listener().events })).wire.close();
  const heard = listener();
  const opened = wire(await openPinned({ host: "127.0.0.1", port: server.port, pin: createPin(file), events: heard.events, expectName: "another-name" }));
  assert.deepEqual([opened.first, opened.named], [false, false]);
  server.drop();
  await until(() => heard.closed === 1);
  await server.close();
});

test("a different certificate afterwards is refused with a plain reason, before a single byte is sent, and the note is left as it was", async () => {
  const first = makeCertificate(name);
  const real = await serve(first);
  const file = await folder();
  wire(await openPinned({ host: "127.0.0.1", port: real.port, pin: createPin(file), events: listener().events })).wire.close();
  await real.close();
  const before = await readFile(file, "utf8");
  const other = await serve(makeCertificate(name));
  const heard = listener();
  const opened = await openPinned({ host: "127.0.0.1", port: other.port, pin: createPin(file), events: heard.events, expectName: name });
  assert.deepEqual(opened, { ok: false, why: certificateChanged });
  assert.equal(certificateChanged, "the printer's certificate changed");
  await wait(50);
  assert.equal(other.got.length, 0);
  assert.equal(heard.data.length, 0);
  assert.equal(await readFile(file, "utf8"), before);
  await other.close();
});

test("trusting again is deliberate: only after the note is forgotten is a new certificate taken", async () => {
  const file = await folder();
  const pin = createPin(file);
  const old = await serve(makeCertificate(name));
  wire(await openPinned({ host: "127.0.0.1", port: old.port, pin, events: listener().events })).wire.close();
  await old.close();
  const made = makeCertificate(name);
  const next = await serve(made);
  assert.deepEqual(await openPinned({ host: "127.0.0.1", port: next.port, pin, events: listener().events }), { ok: false, why: certificateChanged });
  await repin(pin);
  assert.equal(await pin.read(), null);
  const opened = wire(await openPinned({ host: "127.0.0.1", port: next.port, pin, events: listener().events }));
  assert.equal(opened.first, true);
  assert.equal(await pin.read(), made.fingerprint);
  opened.wire.close();
  await repin(pin);
  await repin(pin);
  await next.close();
});

test("a note that can't be read or can't be kept means no connection: never trust without one", async () => {
  const server = await serve(makeCertificate(name));
  const file = await folder();
  const pin = createPin(file);
  wire(await openPinned({ host: "127.0.0.1", port: server.port, pin, events: listener().events })).wire.close();
  for (const damaged of ["", "{", "[]", '{"v":1,"sha256":"abc"}', '{"v":2,"sha256":"' + "a".repeat(64) + '"}', '{"v":1,"sha256":"' + "A".repeat(64) + '"}']) {
    await writeFile(file, damaged);
    assert.deepEqual(await openPinned({ host: "127.0.0.1", port: server.port, pin, events: listener().events }), { ok: false, why: pinUnreadable });
    assert.equal(await readFile(file, "utf8"), damaged);
    assert.equal(readPin(damaged), null);
  }
  const unsaved = createPin(await folder(), undefined, async () => {
    throw new Error("disk full");
  });
  assert.deepEqual(await openPinned({ host: "127.0.0.1", port: server.port, pin: unsaved, events: listener().events }), { ok: false, why: pinNotSaved });
  await wait(30);
  assert.equal(server.got.length, 0);
  await assert.rejects(createPin(await folder()).keep("not a fingerprint"));
  await server.close();
});

test("nothing listening, and something that never finishes the handshake, are each a plain reason", async () => {
  const closed = await serve(makeCertificate(name));
  await closed.close();
  assert.deepEqual(await openPinned({ host: "127.0.0.1", port: closed.port, pin: createPin(await folder()), events: listener().events }), { ok: false, why: notReached });
  const held = new Set<net.Socket>();
  const silent = net.createServer((socket) => void held.add(socket));
  leftOpen.push(() => {
    for (const socket of held) socket.destroy();
    silent.close();
  });
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
  const file = await folder();
  assert.deepEqual(await openPinned({ host: "127.0.0.1", port: (silent.address() as net.AddressInfo).port, pin: createPin(file), events: listener().events, waitMs: 80 }), { ok: false, why: tookTooLong });
  await assert.rejects(stat(file));
  for (const socket of held) socket.destroy();
  await new Promise((resolve) => silent.close(resolve));
});

function fake(raw: Buffer | null): { socket: SecureSocket; written: Buffer[]; destroyed: number; fire(event: string, value?: unknown): void } {
  const listeners = new Map<string, ((value?: unknown) => void)[]>();
  const add = (event: string, listener: (value?: unknown) => void) => void listeners.set(event, [...(listeners.get(event) ?? []), listener]);
  const state = { written: [] as Buffer[], destroyed: 0 };
  return {
    written: state.written,
    get destroyed() {
      return state.destroyed;
    },
    fire: (event, value) => {
      for (const listener of listeners.get(event) ?? []) listener(value);
    },
    socket: {
      once: add as SecureSocket["once"],
      on: add as SecureSocket["on"],
      getPeerX509Certificate: () => (raw === null ? undefined : { raw, subject: `CN=${name}` }),
      write: (bytes: Buffer) => void state.written.push(bytes),
      destroy: () => void (state.destroyed += 1),
      pause: () => undefined,
      resume: () => undefined,
    },
  };
}

test("with a stand-in socket: no certificate, a changed one, and bytes before the check all end with the socket destroyed and nothing written", async () => {
  const file = await folder();
  const pin = createPin(file);
  await pin.keep("a".repeat(64));
  for (const raw of [null, Buffer.alloc(0), Buffer.from("some other certificate")]) {
    const made = fake(raw);
    const opening = openPinned({ host: "192.168.1.5", pin, events: listener().events, connect: () => made.socket });
    made.fire("secureConnect");
    const opened = await opening;
    assert.deepEqual(opened, { ok: false, why: raw === null || raw.length === 0 ? noCertificate : certificateChanged });
    assert.equal(made.destroyed >= 1, true);
    assert.equal(made.written.length, 0);
  }
  const early = fake(Buffer.from("x"));
  const heard = listener();
  const opening = openPinned({ host: "192.168.1.5", pin, events: heard.events, connect: () => early.socket, waitMs: 50 });
  early.fire("data", Buffer.from("too soon"));
  assert.equal(early.destroyed, 1);
  assert.equal(heard.data.length, 0);
  early.fire("close");
  assert.deepEqual(await opening, { ok: false, why: notReached });
  const thrown = await openPinned({ host: "192.168.1.5", pin, events: listener().events, connect: () => {
    throw new Error("connect EHOSTUNREACH 192.168.1.5:8883");
  } });
  assert.deepEqual(thrown, { ok: false, why: notReached });
});

test("the options the hub connects with never ask for the chain to be checked by Node, because the fingerprint is checked instead, and name the port", async () => {
  const seen: unknown[] = [];
  const made = fake(Buffer.from("certificate"));
  const pin = createPin(await folder());
  const opening = openPinned({ host: "192.168.1.5", pin, events: listener().events, connect: (options) => {
    seen.push(options);
    return made.socket;
  } });
  made.fire("secureConnect");
  const opened = wire(await opening);
  assert.deepEqual(seen, [{ host: "192.168.1.5", port: 8883, rejectUnauthorized: false }]);
  assert.equal(await pin.read(), fingerprintOf(Buffer.from("certificate")));
  assert.deepEqual([opened.first, opened.named], [true, false]);
  opened.wire.write(Buffer.from("now"));
  assert.equal(made.written.length, 1);
});

test("the hash of the certificate's public key is kept beside its fingerprint, for checking the printer's file service, and added to an older note without trusting anything new", async () => {
  const made = makeCertificate(name);
  const server = await serve(made);
  const file = await folder();
  const pin = createPin(file);
  await pin.keep(made.fingerprint);
  assert.equal(await pin.key?.(), null, "a note from before has no key");
  wire(await openPinned({ host: "127.0.0.1", port: server.port, pin, events: listener().events })).wire.close();
  const kept = await pin.key?.();
  assert.match(kept ?? "", keyPattern);
  assert.equal(kept, keyOf(made));
  assert.equal(await pin.read(), made.fingerprint);
  const other = await serve(makeCertificate(name));
  assert.deepEqual(await openPinned({ host: "127.0.0.1", port: other.port, pin, events: listener().events }), { ok: false, why: certificateChanged });
  assert.equal(await pin.key?.(), keyOf(made), "a changed certificate changes nothing that's kept");
  await assert.rejects(pin.keep(made.fingerprint, "not a key"));
  assert.deepEqual([readPinKey("{}"), readPinKey(JSON.stringify({ v: 1, sha256: made.fingerprint, at: "x", key: "short" })), readPinKey("nonsense")], [null, null, null]);
  await repin(pin);
  assert.equal(await pin.key?.(), null, "forgetting the note forgets the key with it");
  await Promise.all([server.close(), other.close()]);
});
