// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const folder = new URL("./src/studio/", import.meta.url);
const files = new Map(readdirSync(folder).filter((name) => /\.tsx?$/.test(name)).map((name) => [name, readFileSync(new URL(name, folder), "utf8")]));

test("the shared studio files are all there and lean on nothing of either studio's", () => {
  assert.deepEqual([...files.keys()].sort(), ["autosave.ts", "back.ts", "front.tsx", "guests.ts", "history.ts", "icons.tsx", "keys.ts", "leaving.ts", "lessons.tsx", "nunchuk.ts", "photo-door.ts", "place.ts", "saved.tsx", "shape.ts", "sheet.tsx", "shelf.tsx", "strip.tsx", "tabs.tsx", "thumb.tsx", "title.tsx"]);
  for (const [name, text] of files) {
    for (const [, from] of text.matchAll(/from "([^"]+)"/g)) assert.match(from, /^(?:preact(?:\/hooks)?|\.\/[a-z-]+\.js)$/, `${name} imports ${from}`);
  }
});

test("they write no HTML, no comments, no outside address, and every class comes from the studio's prefix", () => {
  for (const [name, text] of files) {
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML|\beval\(|new Function|<style|\sstyle=/, name);
    assert.doesNotMatch(text, /(^|[^:"'`\\])\/\/(?!\/)|\/\*/m, `${name} has a comment`);
    assert.doesNotMatch(text, /https?:\/\//, name);
    for (const [, classes] of text.matchAll(/\bclass=(\{`[^`]*`\}|"[^"]*")/g)) {
      assert.match(classes, /^\{`/, `${name}: class ${classes} is fixed, not the studio's own`);
      for (const one of classes.slice(2, -2).replace(/\$\{[^}]*\?[^}]*\}/g, "").split(/\s+/).filter(Boolean)) assert.match(one, /^\$\{(?:p|prefix)\}-/, `${name}: ${one}`);
    }
    assert.doesNotMatch(text, /["'`]cs-|["'`]pc-|\.cs-|\.pc-/, `${name} names one studio's classes`);
  }
});

test("their buttons are real buttons with a type, icon-only ones are named, and sheets close on Back", () => {
  for (const [name, text] of files) {
    for (const [tag] of text.matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="(button|submit)"/, `${name}: ${tag}`);
    for (const [, attributes, inner] of text.matchAll(/<button\b([^>]*)>\s*<([A-Z][A-Za-z]*Icon)\b[^>]*\/>\s*<\/button>/g)) assert.match(attributes, /aria-label=/, `${name}: an icon-only button (${inner}) needs an aria-label`);
    assert.doesNotMatch(text.replace(/function SheetFrame[^]*?\n}\n/, ""), /role="dialog"|<dialog/, `${name}: a window over the studio is a Sheet`);
  }
  assert.match(files.get("sheet.tsx") ?? "", /export function Sheet\(props: SheetProps\) \{\s*useBack\(true, props\.onClose\);/);
  assert.match(files.get("lessons.tsx") ?? "", /target="_blank" rel="noopener noreferrer"/);
});

test("the shape's pieces all draw with the one prefix of studio-shape.css, no older piece does, and nothing of theirs is kept on the device or asked of the hub", () => {
  const pieces = ["front.tsx", "shelf.tsx", "strip.tsx", "tabs.tsx", "thumb.tsx", "title.tsx"];
  assert.match(files.get("shape.ts") ?? "", /^export const p = "stu";\n/);
  for (const [name, text] of files) {
    assert.equal(/import \{ p\b[^}]*\} from "\.\/shape\.js";/.test(text), pieces.includes(name), name);
    if (!pieces.includes(name) && name !== "place.ts" && name !== "shape.ts") continue;
    assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB|caches|document\.cookie|\bfetch\(|\/api\//, name);
    assert.doesNotMatch(text, /\bprefix=\{(?!p\})|\bprefix="/, `${name} passes on its own prefix only`);
    assert.doesNotMatch(text, /\u2014/, name);
  }
});
