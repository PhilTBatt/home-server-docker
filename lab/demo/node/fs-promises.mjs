import { promises } from "./fs.mjs";
export const { access, appendFile, chmod, chown, constants, copyFile, cp, link, lstat, mkdir, mkdtemp, open, readFile, readdir, readlink, realpath, rename, rm, rmdir, stat, statfs, symlink, truncate, unlink, utimes, writeFile } = promises;
export default promises;
