import { Buffer } from "./buffer.mjs";
import { dirname, join, relative, resolve } from "./path.mjs";
import { Readable, Writable } from "./stream.mjs";
import { fileURLToPath } from "./url.mjs";

export const constants = { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1, O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_EXCL: 128, O_TRUNC: 512, O_APPEND: 1024, O_DIRECTORY: 65536, O_NOFOLLOW: 131072, O_NONBLOCK: 2048, COPYFILE_EXCL: 1, S_IFMT: 61440, S_IFREG: 32768, S_IFDIR: 16384, S_IFLNK: 40960 };
const clock = () => Date.now();
let made = 0;
const node = (more) => ({ bytes: null, mode: 0o644, at: clock(), born: clock(), ino: (made += 1), ...more });
const disk = new Map([["/", node({ folder: true, mode: 0o755 })]]);
const room = 8 * 2 ** 30;
const why = { ENOENT: "no such file or directory", EEXIST: "file already exists", EISDIR: "illegal operation on a directory", ENOTDIR: "not a directory", ENOTEMPTY: "directory not empty", ELOOP: "too many symbolic links encountered", EBADF: "bad file descriptor", EINVAL: "invalid argument" };
const numbers = { ENOENT: -2, EEXIST: -17, EISDIR: -21, ENOTDIR: -20, ENOTEMPTY: -39, ELOOP: -40, EBADF: -9, EINVAL: -22 };
const fault = (code, syscall, path) => Object.assign(new Error(`${code}: ${why[code]}, ${syscall} '${path}'`), { code, errno: numbers[code], syscall, path });
const placeOf = (path) => resolve(typeof path === "string" ? path : path instanceof URL || path?.href !== undefined ? fileURLToPath(path) : String(path));

function follow(path, syscall, last = true) {
  let at = placeOf(path);
  for (let turn = 0; turn < 20; turn += 1) {
    const one = disk.get(at);
    if (one === undefined) {
      const over = disk.get(dirname(at));
      if (over !== undefined && !over.folder) throw fault("ENOTDIR", syscall, path);
      return { at, one: null };
    }
    if (one.link === undefined || !last) return { at, one };
    at = resolve(dirname(at), one.link);
  }
  throw fault("ELOOP", syscall, path);
}
function need(path, syscall, last) {
  const found = follow(path, syscall, last);
  if (found.one === null) throw fault("ENOENT", syscall, path);
  return found;
}
function roomFor(at, syscall, path) {
  const over = disk.get(dirname(at));
  if (over === undefined) throw fault("ENOENT", syscall, path);
  if (!over.folder) throw fault("ENOTDIR", syscall, path);
  over.at = clock();
}
const inside = (at) => {
  const start = at === "/" ? "/" : `${at}/`;
  return [...disk.keys()].filter((one) => one !== at && one.startsWith(start));
};
const namesIn = (at) => {
  const start = at === "/" ? 1 : at.length + 1;
  return inside(at).filter((one) => !one.slice(start).includes("/")).map((one) => one.slice(start)).sort();
};
const textOf = (options) => (typeof options === "string" ? options : options?.encoding ?? null);
const bytesOf = (value, encoding) => (typeof value === "string" ? Buffer.from(value, encoding ?? "utf8") : Buffer.from(value.buffer === undefined ? value : new Uint8Array(value.buffer, value.byteOffset, value.byteLength)));

class Stats {
  constructor(one, big) {
    const size = one.bytes?.length ?? 0;
    const number = big ? BigInt : (value) => value;
    Object.assign(this, { dev: number(1), ino: number(one.ino), nlink: number(1), uid: number(1000), gid: number(1000), size: number(size), blocks: number(Math.ceil(size / 512)), blksize: number(4096), mode: number(one.mode | (one.folder ? 16384 : one.link === undefined ? 32768 : 40960)) });
    for (const [name, at] of [["atime", one.at], ["mtime", one.at], ["ctime", one.at], ["birthtime", one.born]]) {
      this[`${name}Ms`] = big ? BigInt(Math.trunc(at)) : at;
      if (big) this[`${name}Ns`] = BigInt(Math.trunc(at)) * 1000000n;
      this[name] = new Date(at);
    }
    Object.defineProperty(this, "what", { value: one });
  }
  isFile() {
    return !this.what.folder && this.what.link === undefined;
  }
  isDirectory() {
    return this.what.folder === true;
  }
  isSymbolicLink() {
    return this.what.link !== undefined;
  }
  isFIFO() {
    return false;
  }
  isSocket() {
    return false;
  }
  isBlockDevice() {
    return false;
  }
  isCharacterDevice() {
    return false;
  }
}
export class Dirent {
  constructor(name, parentPath, one) {
    Object.assign(this, { name, parentPath, path: parentPath });
    Object.defineProperty(this, "what", { value: one });
  }
}
for (const name of ["isFile", "isDirectory", "isSymbolicLink", "isFIFO", "isSocket", "isBlockDevice", "isCharacterDevice"]) Dirent.prototype[name] = Stats.prototype[name];

const flagsOf = (flag = "r") => {
  if (typeof flag === "string") {
    const text = flag.replace("s", "");
    return { reads: /^r|\+/.test(text), writes: /[wa+]/.test(text), makes: /^[wa]/.test(text), only: text.includes("x"), clears: text.startsWith("w"), adds: text.startsWith("a") };
  }
  const has = (bit) => (flag & bit) !== 0;
  return { reads: (flag & 3) !== 1, writes: (flag & 3) !== 0, makes: has(64), only: has(128), clears: has(512), adds: has(1024), folder: has(65536), noLinks: has(131072) };
};
function openAt(path, flag, mode) {
  const way = flagsOf(flag);
  const found = follow(path, "open", !way.noLinks);
  if (found.one !== null) {
    if (way.noLinks && found.one.link !== undefined) throw fault("ELOOP", "open", path);
    if (way.makes && way.only) throw fault("EEXIST", "open", path);
    if (way.folder && !found.one.folder) throw fault("ENOTDIR", "open", path);
    if (way.writes && found.one.folder) throw fault("EISDIR", "open", path);
  } else {
    if (!way.makes) throw fault("ENOENT", "open", path);
    roomFor(found.at, "open", path);
    found.one = node({ bytes: Buffer.alloc(0), mode: mode ?? 0o644 });
    disk.set(found.at, found.one);
  }
  if (way.clears && !found.one.folder) {
    found.one.bytes = Buffer.alloc(0);
    found.one.at = clock();
  }
  return { ...found, way };
}

function mostFiles(kit) {
  const does = {
    readFile(path, options) {
      const { one } = openAt(path, options?.flag ?? "r");
      if (one.folder) throw fault("EISDIR", "read", path);
      const encoding = textOf(options);
      return encoding === null ? Buffer.from(one.bytes) : one.bytes.toString(encoding);
    },
    writeFile(path, value, options) {
      const { one, way } = openAt(path, options?.flag ?? "w", options?.mode);
      const bytes = bytesOf(value, textOf(options));
      one.bytes = way.adds ? Buffer.concat([one.bytes, bytes]) : bytes;
      one.at = clock();
    },
    appendFile(path, value, options) {
      does.writeFile(path, value, { ...(typeof options === "string" ? { encoding: options } : options), flag: "a" });
    },
    mkdir(path, options) {
      const at = placeOf(path);
      const deep = options?.recursive === true;
      const found = follow(path, "mkdir");
      if (found.one !== null) {
        if (deep && found.one.folder) return undefined;
        throw fault("EEXIST", "mkdir", path);
      }
      if (!disk.has(dirname(at)) && deep) does.mkdir(dirname(at), options);
      roomFor(at, "mkdir", path);
      disk.set(at, node({ folder: true, mode: (typeof options === "number" ? options : options?.mode) ?? 0o755 }));
      return at;
    },
    mkdtemp(start) {
      const at = `${start}${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;
      does.mkdir(at, { mode: 0o700 });
      return at;
    },
    readdir(path, options) {
      const { at, one } = need(path, "scandir");
      if (!one.folder) throw fault("ENOTDIR", "scandir", path);
      const typed = typeof options === "object" && options?.withFileTypes === true;
      const names = options?.recursive === true ? inside(at).map((name) => relative(at, name)).sort() : namesIn(at);
      return typed ? names.map((name) => new Dirent(name.split("/").pop(), dirname(join(at, name)), disk.get(join(at, name)))) : names;
    },
    stat: (path, options) => new Stats(need(path, "stat").one, options?.bigint === true),
    lstat: (path, options) => new Stats(need(path, "lstat", false).one, options?.bigint === true),
    access(path) {
      need(path, "access");
    },
    realpath: (path) => need(path, "realpath").at,
    readlink(path) {
      const { one } = need(path, "readlink", false);
      if (one.link === undefined) throw fault("EINVAL", "readlink", path);
      return one.link;
    },
    symlink(to, path) {
      const { at, one } = follow(path, "symlink", false);
      if (one !== null) throw fault("EEXIST", "symlink", path);
      roomFor(at, "symlink", path);
      disk.set(at, node({ link: to, mode: 0o777 }));
    },
    chmod(path, mode) {
      need(path, "chmod").one.mode = typeof mode === "string" ? Number.parseInt(mode, 8) : mode;
    },
    chown(path) {
      need(path, "chown");
    },
    utimes(path, _, at) {
      need(path, "utime").one.at = typeof at === "number" ? at * 1000 : Number(at);
    },
    truncate(path, size = 0) {
      const { one } = need(path, "truncate");
      one.bytes = Buffer.concat([one.bytes], size);
    },
    unlink(path) {
      const { at, one } = need(path, "unlink", false);
      if (one.folder) throw fault("EISDIR", "unlink", path);
      disk.delete(at);
    },
    rmdir(path) {
      const { at, one } = need(path, "rmdir", false);
      if (!one.folder) throw fault("ENOTDIR", "rmdir", path);
      if (namesIn(at).length > 0) throw fault("ENOTEMPTY", "rmdir", path);
      disk.delete(at);
    },
    rm(path, options) {
      const { at, one } = follow(path, "rm", false);
      if (one === null) {
        if (options?.force === true) return;
        throw fault("ENOENT", "rm", path);
      }
      if (one.folder && options?.recursive !== true) throw Object.assign(fault("EISDIR", "rm", path), { code: "ERR_FS_EISDIR" });
      for (const name of inside(at)) disk.delete(name);
      disk.delete(at);
    },
    rename(from, to) {
      const { at, one } = need(from, "rename", false);
      const there = placeOf(to);
      const old = disk.get(there);
      if (old !== undefined && there !== at) {
        if (old.folder && !one.folder) throw fault("EISDIR", "rename", to);
        if (old.folder && namesIn(there).length > 0) throw fault("ENOTEMPTY", "rename", to);
        if (!old.folder && one.folder) throw fault("ENOTDIR", "rename", to);
      }
      roomFor(there, "rename", to);
      const held = one.folder ? inside(at) : [];
      for (const name of held) {
        disk.set(`${there}${name.slice(at.length)}`, disk.get(name));
        disk.delete(name);
      }
      disk.delete(at);
      disk.set(there, one);
    },
    copyFile(from, to, mode = 0) {
      const { one } = need(from, "copyfile");
      does.writeFile(to, one.bytes, { flag: (mode & 1) === 1 ? "wx" : "w", mode: one.mode });
    },
    link(from, to) {
      const { one } = need(from, "link");
      if (disk.has(placeOf(to))) throw fault("EEXIST", "link", to);
      disk.set(placeOf(to), one);
    },
    cp(from, to, options) {
      const { at, one } = need(from, "cp");
      if (!one.folder) return does.copyFile(from, to);
      does.mkdir(to, { recursive: true });
      for (const name of inside(at)) {
        const held = disk.get(name);
        const there = `${placeOf(to)}${name.slice(at.length)}`;
        if (held.folder) does.mkdir(there, { recursive: true });
        else does.writeFile(there, held.bytes);
      }
      return options === undefined ? undefined : undefined;
    },
    statfs(_, options) {
      const used = [...disk.values()].reduce((sum, one) => sum + (one.bytes?.length ?? 0), 0);
      const number = options?.bigint === true ? BigInt : (value) => value;
      const whole = Math.round((250 * 2 ** 30) / 4096);
      const free = Math.round((132 * 2 ** 30 - used) / 4096);
      return { type: number(61267), bsize: number(4096), blocks: number(whole), bfree: number(free), bavail: number(free), files: number(room), ffree: number(room) };
    },
  };
  return Object.assign(kit, does);
}
const now = mostFiles({});

class FileHandle {
  constructor(path, flag, mode) {
    Object.assign(this, openAt(path, flag, mode), { path, place: 0, open: true, fd: (made += 1) });
  }
  check() {
    if (!this.open) throw fault("EBADF", "read", this.path);
    return this.one;
  }
  async stat(options) {
    return new Stats(this.check(), options?.bigint === true);
  }
  async readFile(options) {
    if (this.check().folder) throw fault("EISDIR", "read", this.path);
    const rest = this.one.bytes.subarray(this.place);
    this.place = this.one.bytes.length;
    const encoding = textOf(options);
    return encoding === null ? Buffer.from(rest) : rest.toString(encoding);
  }
  async read(given, second, third, fourth) {
    const plain = given instanceof Uint8Array || ArrayBuffer.isView(given);
    const options = plain ? (typeof second === "object" && second !== null ? second : { offset: second, length: third, position: fourth }) : (given ?? {});
    const buffer = plain ? given : (options.buffer ?? Buffer.alloc(16384));
    const offset = options.offset ?? 0;
    const length = options.length ?? buffer.byteLength - offset;
    const from = options.position === null || options.position === undefined || options.position === -1 ? this.place : Number(options.position);
    const part = this.check().bytes.subarray(from, from + length);
    buffer.set(part, offset);
    if (options.position === null || options.position === undefined || options.position === -1) this.place += part.length;
    return { bytesRead: part.length, buffer };
  }
  async write(value, second, third, fourth) {
    const text = typeof value === "string";
    const offset = text ? 0 : (typeof second === "object" ? second?.offset : second) ?? 0;
    const bytes = text ? Buffer.from(value, third ?? "utf8") : Buffer.from(value).subarray(offset, offset + ((typeof second === "object" ? second?.length : third) ?? value.length));
    const asked = text ? second : typeof second === "object" ? second?.position : fourth;
    const one = this.check();
    const at = this.way.adds ? one.bytes.length : typeof asked === "number" ? asked : this.place;
    const whole = Buffer.alloc(Math.max(one.bytes.length, at + bytes.length));
    whole.set(one.bytes);
    whole.set(bytes, at);
    one.bytes = whole;
    one.at = clock();
    if (typeof asked !== "number") this.place = at + bytes.length;
    return { bytesWritten: bytes.length, buffer: value };
  }
  async writeFile(value, options) {
    await this.write(bytesOf(value, textOf(options)));
  }
  async appendFile(value, options) {
    await this.writeFile(value, options);
  }
  async truncate(size = 0) {
    this.check().bytes = Buffer.concat([this.one.bytes, Buffer.alloc(Math.max(0, size - this.one.bytes.length))], size);
  }
  async chmod(mode) {
    this.check().mode = mode;
  }
  async utimes(_, at) {
    this.check().at = typeof at === "number" ? at * 1000 : Number(at);
  }
  async sync() {}
  async datasync() {}
  async close() {
    this.open = false;
  }
  async [Symbol.asyncDispose]() {
    this.open = false;
  }
  createReadStream(options) {
    return createReadStream(this.path, { ...options, handle: this });
  }
  createWriteStream(options) {
    return createWriteStream(this.path, { ...options, handle: this });
  }
  async *readLines() {
    yield* (await this.readFile("utf8")).split("\n");
  }
}
export function createReadStream(path, options = {}) {
  const asked = typeof options === "string" ? { encoding: options } : options;
  let at = asked.start ?? 0;
  const step = asked.highWaterMark ?? 65536;
  let one = asked.handle?.one ?? null;
  return Object.assign(new Readable({
    encoding: asked.encoding,
    read() {
      try {
        one ??= openAt(path, "r").one;
        if (one.folder) throw fault("EISDIR", "read", path);
      } catch (error) {
        return void this.destroy(error);
      }
      const end = Math.min(one.bytes.length, at + step, (asked.end ?? Infinity) + 1);
      if (at >= end) return void this.push(null);
      const part = Buffer.from(one.bytes.subarray(at, end));
      at = end;
      this.push(part);
    },
    destroy(error, over) {
      if (asked.handle !== undefined && asked.autoClose !== false) asked.handle.open = false;
      over(error);
    },
  }), { path });
}
export function createWriteStream(path, options = {}) {
  let handle = options.handle ?? null;
  const stream = new Writable({
    write(piece, _, done) {
      if (handle === null) return void done(new Error("not open"));
      handle.write(piece).then(() => {
        stream.bytesWritten += piece.length;
        done();
      }, done);
    },
  });
  Object.assign(stream, { path, bytesWritten: 0 });
  try {
    handle ??= new FileHandle(path, options.flags ?? "w", options.mode);
    queueMicrotask(() => stream.emit("open", handle.fd));
  } catch (error) {
    stream.destroy(error);
  }
  return stream;
}

const later = (run) => async (...args) => run(...args);
export const promises = { ...Object.fromEntries(Object.entries(now).map(([name, run]) => [name, later(run)])), open: async (path, flag, mode) => new FileHandle(path, flag, mode), constants };
export const existsSync = (path) => {
  try {
    return follow(path, "access").one !== null;
  } catch {
    return false;
  }
};
const quiet = (name) => (path, options) => {
  try {
    return now[name](path, options);
  } catch (error) {
    if (options?.throwIfNoEntry === false && error.code === "ENOENT") return undefined;
    throw error;
  }
};
export const statSync = quiet("stat");
export const lstatSync = quiet("lstat");
export const { readFile: readFileSync, writeFile: writeFileSync, appendFile: appendFileSync, mkdir: mkdirSync, mkdtemp: mkdtempSync, readdir: readdirSync, access: accessSync, realpath: realpathSync, readlink: readlinkSync, symlink: symlinkSync, chmod: chmodSync, chown: chownSync, utimes: utimesSync, truncate: truncateSync, unlink: unlinkSync, rmdir: rmdirSync, rm: rmSync, rename: renameSync, copyFile: copyFileSync, link: linkSync, cp: cpSync, statfs: statfsSync } = now;
const withCall = (run) => (...args) => {
  const done = args.pop();
  promises[run](...args).then((value) => done(null, value), done);
};
export const [readFile, writeFile, appendFile, mkdir, readdir, stat, lstat, access, realpath, unlink, rm, rename] = ["readFile", "writeFile", "appendFile", "mkdir", "readdir", "stat", "lstat", "access", "realpath", "unlink", "rm", "rename"].map(withCall);
export const watch = () => ({ close() {}, on() {} });
export const openSync = () => 1;
export const closeSync = () => undefined;
export const writeSync = (_, value) => value.length;
export const fsyncSync = () => undefined;
export const write = (_, value, ...rest) => rest.at(-1)?.(null, value.length);
export default { constants, Dirent, promises, existsSync, statSync, lstatSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, mkdtempSync, readdirSync, accessSync, realpathSync, readlinkSync, symlinkSync, chmodSync, chownSync, utimesSync, truncateSync, unlinkSync, rmdirSync, rmSync, renameSync, copyFileSync, linkSync, cpSync, statfsSync, createReadStream, createWriteStream, readFile, writeFile, appendFile, mkdir, readdir, stat, lstat, access, realpath, unlink, rm, rename, watch, openSync, closeSync, writeSync, fsyncSync, write };
