export const json = (body, status = 200, headers = {}) => ({ status, body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
export const text = (body, type = "text/plain; charset=utf-8", status = 200) => ({ status, body, headers: { "content-type": type } });
export const nothing = (status = 204) => ({ status, body: null, headers: {} });
export const jpeg = (body) => ({ status: 200, body, headers: { "content-type": "image/jpeg" } });
export const sent = (ask) => {
  try {
    return JSON.parse(ask.body);
  } catch {
    return {};
  }
};
