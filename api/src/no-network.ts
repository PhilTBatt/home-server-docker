import dns, { type LookupAddress, type LookupOptions } from "node:dns";
import promises from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import { isIP } from "node:net";

type Found = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

const { lookup } = dns;
const lookupPromise = promises.lookup;

const isHere = (name: unknown) => typeof name !== "string" || name === "" || name === "localhost" || isIP(name) !== 0;

const notFound = (name: string) => Object.assign(new Error(`getaddrinfo ENOTFOUND ${name}, as a test never uses the network`), { code: "ENOTFOUND", errno: -3008, syscall: "getaddrinfo", hostname: name });

function lookupHere(name: string, options: LookupOptions | number | Found, found?: Found) {
  const done = typeof options === "function" ? options : found;
  if (isHere(name) || done === undefined) return Reflect.apply(lookup, dns, found === undefined ? [name, options] : [name, options, found]);
  process.nextTick(() => done(notFound(name), "", 0));
  return {};
}

const lookupPromiseHere = async (name: string, options?: LookupOptions) => (isHere(name) ? lookupPromise(name, options ?? {}) : Promise.reject(notFound(name)));

Object.assign(dns, { lookup: lookupHere });
Object.assign(promises, { lookup: lookupPromiseHere });
syncBuiltinESMExports();
