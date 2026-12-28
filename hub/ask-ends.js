// @ts-check

export const readMostMs = 30_000;
export const sendMostMs = 120_000;

/**
 * @param {unknown} input
 * @param {RequestInit | undefined} init
 * @returns {number | null}
 */
export function endOf(input, init) {
  if (typeof input !== "string" || !input.startsWith("/api/") || (init?.signal ?? null) !== null) return null;
  if ((init?.method ?? "GET") === "GET") return readMostMs;
  return init?.body instanceof Blob ? null : sendMostMs;
}

/**
 * @param {{ fetch: typeof fetch }} scope
 */
export function endAsks(scope) {
  const ask = scope.fetch.bind(scope);
  scope.fetch = async (input, init) => {
    const most = endOf(input, init);
    if (most === null) return ask(input, init);
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(new Error("the hub took too long")), most);
    try {
      const response = await ask(input, { ...init, signal: control.signal });
      if (!(response.headers.get("content-type") ?? "").includes("json")) clearTimeout(timer);
      return response;
    } catch (error) {
      clearTimeout(timer);
      throw error;
    }
  };
}
