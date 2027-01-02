export const fileURLToPath = (url) => decodeURIComponent(new globalThis.URL(url).pathname);
export const pathToFileURL = (path) => new globalThis.URL(`file://${path.split("/").map(encodeURIComponent).join("/")}`);
export const domainToASCII = (name) => {
  try {
    return new globalThis.URL(`http://${name}`).hostname;
  } catch {
    return "";
  }
};
export const domainToUnicode = (name) => name;
export const URL = globalThis.URL;
export const URLSearchParams = globalThis.URLSearchParams;
export default { fileURLToPath, pathToFileURL, domainToASCII, domainToUnicode, URL, URLSearchParams };
