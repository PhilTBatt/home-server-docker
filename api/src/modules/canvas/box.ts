import { sandboxPolicy } from "./box-policy.js";

const anywhereRules: [RegExp, string][] = [
  [/<(?:a|area|link|base|iframe|frame|frameset|object|embed|form|portal|fencedframe|applet)[\s/>]/i, "a tag that loads, links or leaves"],
  [/<meta\b[^>]{0,1000}\bhttp-equiv\b/i, "a meta tag that changes policy or navigates"],
  [/<meta\b[^>]{1000}/i, "a meta tag too long to check"],
  [/speculationrules/i, "speculation rules"],
];

const markupRules: [RegExp, string][] = [
  [/\b(?:src|href|srcset|action|formaction|poster|background|data|ping|xlink:href|cite|longdesc|manifest|codebase|imagesrcset)\s*=\s*(?:["']\s*)?(?!data:|blob:|#)(?:[a-z][a-z0-9+.-]*:|\/\/)/i, "an outside address in an attribute"],
  [/url\(\s*(?:["']\s*)?(?!data:|blob:|#)(?:[a-z][a-z0-9+.-]*:|\/\/)/i, "an outside address in CSS"],
  [/@import/i, "CSS @import"],
];

export function refusals(html: string): string[] {
  const found: string[] = [];
  const markup = html.replace(/(<script\b[^>]{0,1000}>)[\s\S]*?(<\/script\s*>|$)/gi, "$1$2");
  for (const [rules, text] of [[anywhereRules, html], [markupRules, markup]] as const)
    for (const [rule, why] of rules) {
      const match = rule.exec(text);
      if (match) found.push(`${why}: ${JSON.stringify(match[0].slice(0, 60))}`);
    }
  return found;
}

const doctype = /^\uFEFF?\s*<!doctype[^>]*>/i;

export function wrapPage(html: string, guard: string): string {
  if (/<\/script/i.test(guard)) throw new Error("guard must not close its script");
  const tag = `<script>${guard}</script>`;
  const found = doctype.exec(html);
  return found ? found[0] + tag + html.slice(found[0].length) : `<!doctype html>${tag}${html}`;
}

export function sandboxHeaders(hubOrigin: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(sandboxPolicy.sandboxHeaders)) out[name] = value.replace("{hub}", hubOrigin);
  return out;
}

export function frameCsp(): string {
  return sandboxPolicy.iframe.csp;
}
