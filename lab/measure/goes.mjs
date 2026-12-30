export function importsOf(code) {
  const found = code.matchAll(/(?:^|;)[ \t]*(?:import|export)\b[^"'`;()]*?\bfrom\s*["']([^"']+)["']|(?:^|;)[ \t]*import\s*["']([^"']+)["']/gm);
  return [...new Set([...found].map((one) => one[1] ?? one[2]))];
}

export function startsOf(html) {
  const tags = [...html.matchAll(/<(script|link)\b([^>]*)>/g)].map(([, name, rest]) => ({ name, said: Object.fromEntries([...rest.matchAll(/([\w-]+)="([^"]*)"/g)].map((one) => [one[1], one[2]])) }));
  const links = (rel) => tags.filter((one) => one.name === "link" && one.said.rel === rel).map((one) => one.said.href);
  return { modules: tags.filter((one) => one.name === "script" && one.said.type === "module" && one.said.src !== undefined).map((one) => one.said.src), preloads: links("modulepreload"), styles: links("stylesheet") };
}

export function tripsOf(html, read) {
  const { modules, preloads } = startsOf(html);
  const seen = new Set();
  const trips = [];
  let next = [...new Set([...modules, ...preloads])];
  while (next.length > 0) {
    trips.push(next);
    for (const file of next) seen.add(file);
    next = [...new Set(next.flatMap((file) => importsOf(read(file)).map((one) => new URL(one, `https://hub.home/${file}`).pathname.slice(1))))].filter((file) => !seen.has(file));
  }
  return { trips, files: [...seen] };
}
