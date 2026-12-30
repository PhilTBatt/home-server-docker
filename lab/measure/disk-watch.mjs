import { createHash } from "node:crypto";
import fs from "node:fs";
import { basename } from "node:path";

const files = new Map();
const drafts = new Map();
const last = new Map();
const plain = (path) => String(path).replace(/\.([0-9a-f-]{8,36}|\d+\.\d+)(\.(saving|tmp|new))?$/, "").replace(/\.(saving|tmp|new|next|writing)$/, "");
const inside = (path) => typeof path === "string" && path.startsWith(`${process.env.MEASURE_ROOT ?? "\0"}/`);
const of = (path) => {
  const name = plain(path).slice((process.env.MEASURE_ROOT ?? "").length);
  if (!files.has(name)) files.set(name, { writes: 0, bytes: 0, whole: 0, same: 0, moved: 0, flushes: 0, size: 0 });
  return files.get(name);
};
const text = (data) => (typeof data === "string" ? Buffer.from(data) : Buffer.isBuffer(data) || ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : Buffer.alloc(0));
function differs(was, now) {
  const most = Math.min(was.length, now.length);
  let head = 0;
  while (head < most && was[head] === now[head]) head += 1;
  let tail = 0;
  while (tail < most - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail += 1;
  return now.length - head - tail;
}
function whole(path, data) {
  const one = of(path);
  const name = plain(path);
  const was = last.has(name) ? last.get(name) : null;
  one.whole += 1;
  one.size = data.length;
  if (was !== null && was.equals(data)) one.same += 1;
  else one.moved += was === null ? data.length : differs(was, data);
  last.set(name, Buffer.from(data));
}
function remember(path) {
  if (last.has(plain(path))) return;
  try {
    last.set(plain(path), readNow(plain(path)));
  } catch {
    return;
  }
}
const readNow = fs.readFileSync;

function wrote(path, data, added) {
  if (!inside(path)) return;
  const bytes = text(data);
  const one = of(path);
  one.writes += 1;
  one.bytes += bytes.length;
  if (added) {
    one.moved += bytes.length;
    return;
  }
  if (plain(path) === path) whole(path, bytes);
  else drafts.set(path, bytes);
}
function renamed(from, to) {
  if (!inside(to)) return;
  const draft = drafts.get(from);
  drafts.delete(from);
  if (draft !== undefined) whole(to, draft);
}

const { promises } = fs;
const was = { open: promises.open, writeFile: promises.writeFile, appendFile: promises.appendFile, rename: promises.rename };
promises.writeFile = async (path, data, ...more) => {
  if (inside(path)) remember(path);
  const done = await was.writeFile.call(promises, path, data, ...more);
  wrote(path, data, false);
  return done;
};
promises.appendFile = async (path, data, ...more) => {
  const done = await was.appendFile.call(promises, path, data, ...more);
  wrote(path, data, true);
  return done;
};
promises.rename = async (from, to) => {
  if (inside(to)) remember(to);
  const done = await was.rename.call(promises, from, to);
  renamed(from, to);
  return done;
};
promises.open = async (path, flags, ...more) => {
  const handle = await was.open.call(promises, path, flags, ...more);
  if (!inside(path) || !/[wax+]/.test(String(flags ?? "r"))) return handle;
  const adds = /a/.test(String(flags));
  for (const way of ["writeFile", "appendFile", "write"]) {
    const usual = handle[way].bind(handle);
    handle[way] = async (data, ...rest) => {
      const done = await usual(data, ...rest);
      wrote(path, data, adds || way !== "writeFile");
      return done;
    };
  }
  for (const way of ["sync", "datasync"]) {
    const usual = handle[way].bind(handle);
    handle[way] = async () => {
      of(path).flushes += 1;
      return usual();
    };
  }
  return handle;
};
for (const [way, adds] of [["writeFileSync", false], ["appendFileSync", true]]) {
  const usual = fs[way];
  fs[way] = (path, data, ...more) => {
    if (!adds && inside(path)) remember(path);
    const done = usual.call(fs, path, data, ...more);
    wrote(path, data, adds);
    return done;
  };
}
const renameNow = fs.renameSync;
fs.renameSync = (from, to) => {
  if (inside(to)) remember(to);
  renameNow.call(fs, from, to);
  renamed(from, to);
};

process.on("message", ({ id, what, clear }) => {
  if (what !== "written") return;
  const list = [...files].map(([file, one]) => ({ file, name: basename(file), ...one }));
  if (clear) files.clear();
  process.send({ id, done: list });
});
