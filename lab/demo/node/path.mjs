const tidy = (path, rooted) => {
  const out = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") out.push(part);
    else if (out.length > 0 && out.at(-1) !== "..") out.pop();
    else if (!rooted) out.push("..");
  }
  return out.join("/");
};
export const sep = "/";
export const delimiter = ":";
export const isAbsolute = (path) => path.startsWith("/");
export function normalize(path) {
  const rooted = isAbsolute(path);
  const made = tidy(path, rooted);
  if (made === "") return rooted ? "/" : path.endsWith("/") ? "./" : ".";
  return `${rooted ? "/" : ""}${made}${path.endsWith("/") ? "/" : ""}`;
}
export const join = (...parts) => normalize(parts.filter((part) => part !== "").join("/") || ".");
export function resolve(...parts) {
  let whole = "";
  for (let index = parts.length - 1; index >= 0 && !whole.startsWith("/"); index -= 1) if (parts[index] !== "") whole = whole === "" ? parts[index] : `${parts[index]}/${whole}`;
  if (!whole.startsWith("/")) whole = `/app/${whole}`;
  return `/${tidy(whole, true)}`;
}
export function dirname(path) {
  const bare = path.replace(/(?<=.)\/+$/, "");
  const at = bare.lastIndexOf("/");
  return at === -1 ? "." : at === 0 ? "/" : bare.slice(0, at);
}
export function basename(path, end) {
  const name = path.replace(/\/+$/, "").split("/").pop();
  return end !== undefined && name !== end && name.endsWith(end) ? name.slice(0, -end.length) : name;
}
export const extname = (path) => /[^./][^/]*(\.[^./]*)$/.exec(basename(path))?.[1] ?? "";
export function relative(from, to) {
  const one = resolve(from).split("/").filter(Boolean);
  const other = resolve(to).split("/").filter(Boolean);
  let same = 0;
  while (same < one.length && same < other.length && one[same] === other[same]) same += 1;
  return [...one.slice(same).map(() => ".."), ...other.slice(same)].join("/");
}
export const parse = (path) => ({ root: isAbsolute(path) ? "/" : "", dir: dirname(path), base: basename(path), ext: extname(path), name: basename(path, extname(path)) });
export const posix = { sep, delimiter, isAbsolute, normalize, join, resolve, dirname, basename, extname, relative, parse };
export const win32 = posix;
export default { ...posix, posix, win32 };
