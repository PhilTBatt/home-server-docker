export const apiUrl = "http://api:3000";

export type ApiGet = (path: string) => Promise<unknown>;
export type ApiPost = (path: string, body?: Record<string, unknown>) => Promise<unknown>;
export type ApiDelete = (path: string) => Promise<unknown>;

export const mostProblems = 6;

function oneLine(text: string): string {
  return text.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

async function saidWhy(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const error = fields.error;
  if (typeof error !== "string") return "";
  const text = oneLine(error);
  const problems = Array.isArray(fields.problems) ? fields.problems.filter((one): one is string => typeof one === "string").slice(0, mostProblems).map(oneLine).filter((one) => one !== "") : [];
  if (text === "") return "";
  return problems.length === 0 ? `: ${text}` : `: ${text} (${problems.join("; ")})`;
}

function createApiRequest(method: "GET" | "POST" | "DELETE", token: string, timeoutMs: number) {
  return async (path: string, body?: Record<string, unknown>): Promise<unknown> => {
    const response = await fetch(`${apiUrl}${path}`, {
      method,
      headers: body === undefined ? { Authorization: `Bearer ${token}` } : { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    }).catch((error: Error) => {
      throw new Error(error.name === "TimeoutError" ? "The API didn't answer in time" : "Couldn't reach the API");
    });
    if (!response.ok) throw new Error(`The API replied ${response.status} to ${path}${await saidWhy(response)}`);
    return response.json();
  };
}

export function createApiGet(token: string, timeoutMs = 10_000): ApiGet {
  const request = createApiRequest("GET", token, timeoutMs);
  return (path) => request(path);
}

export function createApiPost(token: string, timeoutMs = 10_000): ApiPost {
  return createApiRequest("POST", token, timeoutMs);
}

export function createApiDelete(token: string, timeoutMs = 10_000): ApiDelete {
  const request = createApiRequest("DELETE", token, timeoutMs);
  return (path) => request(path);
}