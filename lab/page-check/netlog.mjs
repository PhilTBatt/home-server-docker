import { existsSync, readFileSync } from "node:fs";

const networkEvent = /^(?:URL_REQUEST|HTTP_STREAM|HOST_RESOLVER|TCP_|SOCKET|UDP_|SSL_|CORS_REQUEST|PRECONNECT|HTTP2|HTTP3|QUIC|WEB_SOCKET|DNS_TRANSACTION|SPDY|CONNECT_JOB|TRANSPORT_CONNECT|HTTP_TRANSACTION|PROXY_RESOLUTION_SERVICE|URL_LOADER|WEBRTC|P2P|STUN)/;
const quiet = /CONFIG_CHANGED/;
const chromeOwn = new Set(["www.google.com", "google.com", "accounts.google.com", "clients2.google.com", "update.googleapis.com", "safebrowsingohttpgateway.googleapis.com", "android.clients.google.com"]);
const allowed = new Set(["hub.test", "sandbox.test", "127.0.0.1", "localhost"]);
const urlHost = /[a-z][a-z0-9+.-]*:\/\/(?:[^/@\s"]*@)?((?:[a-z0-9-]+\.)*[a-z0-9-]+|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[[0-9a-f:]+\])/gi;
const bareHost = /^((?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[[0-9a-f:]+\])(?::\d+)?$/i;
const hostKeys = new Set(["address", "host", "hostname", "remote_address", "destination", "server", "peer_address", "dns_server"]);

function realIp(host) {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return true;
  return host.split(".").every((part) => Number(part) <= 255);
}

export function hostsReached(file) {
  if (!existsSync(file)) return { hosts: [], read: false };
  const text = readFileSync(file, "utf8");
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    try {
      data = JSON.parse(text.trim().replace(/,\s*$/, "") + "]}");
    } catch {
      return { hosts: [], read: false };
    }
  }
  const names = Object.fromEntries(Object.entries(data.constants?.logEventTypes ?? {}).map(([name, id]) => [id, name]));
  const found = new Map();
  const note = (host, type) => {
    const name = host.toLowerCase();
    if (!realIp(name) || allowed.has(name) || chromeOwn.has(name)) return;
    if (!found.has(name)) found.set(name, type);
  };
  const walk = (value, type, key) => {
    if (typeof value === "string") {
      for (const match of value.matchAll(urlHost)) note(match[1], type);
      if (hostKeys.has(key)) {
        const bare = bareHost.exec(value.trim());
        if (bare) note(bare[1], type);
      }
    } else if (value && typeof value === "object") {
      for (const [inner, item] of Object.entries(value)) walk(item, type, Array.isArray(value) ? key : inner);
    }
  };
  for (const event of data.events ?? []) {
    const type = names[event.type] ?? String(event.type);
    if (!networkEvent.test(type) || quiet.test(type)) continue;
    walk(event.params, type, "");
  }
  return { hosts: [...found.entries()].map(([host, type]) => ({ host, type })), read: true };
}
