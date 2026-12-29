export type Edit = { text: string; start: number; end: number };
export const tabSize = 4;
export const keyRow: readonly { key: string; label: string; name: string }[] = [
  { key: "indent", label: "⇥", name: "Indent" },
  { key: "dedent", label: "⇤", name: "Dedent" },
  { key: ".", label: ".", name: "Dot" },
  { key: ":", label: ":", name: "Colon" },
  { key: "(", label: "(", name: "Open bracket" },
  { key: ")", label: ")", name: "Close bracket" },
  { key: "[", label: "[", name: "Open square bracket" },
  { key: "]", label: "]", name: "Close square bracket" },
  { key: "=", label: "=", name: "Equals" },
  { key: '"', label: '"', name: "Quote" },
  { key: "#", label: "#", name: "Hash" },
  { key: "_", label: "_", name: "Underscore" },
];

function lineStart(text: string, offset: number): number {
  return offset <= 0 ? 0 : text.lastIndexOf("\n", offset - 1) + 1;
}

function lineEnd(text: string, offset: number): number {
  const end = text.indexOf("\n", offset);
  return end < 0 ? text.length : end;
}

export function inserted(edit: Edit, words: string): Edit {
  const at = edit.start + words.length;
  return { text: edit.text.slice(0, edit.start) + words + edit.text.slice(edit.end), start: at, end: at };
}

export function entered(edit: Edit): Edit {
  const from = lineStart(edit.text, edit.start);
  const before = edit.text.slice(from, edit.start);
  const lead = /^[ \t]*/.exec(before)?.[0] ?? "";
  const code = (codeLines(before)[0]?.text ?? "").trimEnd();
  return inserted(edit, `\n${lead}${code.endsWith(":") ? " ".repeat(tabSize) : ""}`);
}

export function indented(edit: Edit): Edit {
  if (edit.start === edit.end) {
    const column = edit.start - lineStart(edit.text, edit.start);
    return inserted(edit, " ".repeat(tabSize - (column % tabSize)));
  }
  const from = lineStart(edit.text, edit.start);
  const to = lineEnd(edit.text, Math.max(edit.start, edit.end - 1));
  const lines = edit.text.slice(from, to).split("\n");
  const block = lines.map((line) => (line.trim() === "" ? line : " ".repeat(tabSize) + line)).join("\n");
  const firstGrew = (lines[0] ?? "").trim() === "" ? 0 : tabSize;
  return { text: edit.text.slice(0, from) + block + edit.text.slice(to), start: edit.start + firstGrew, end: edit.end + block.length - (to - from) };
}

export function dedented(edit: Edit): Edit {
  const from = lineStart(edit.text, edit.start);
  const to = lineEnd(edit.text, edit.start === edit.end ? edit.end : Math.max(edit.start, edit.end - 1));
  const lines = edit.text.slice(from, to).split("\n");
  const cuts = lines.map((line) => (line.startsWith("\t") ? 1 : Math.min(tabSize, (/^ */.exec(line)?.[0] ?? "").length)));
  const block = lines.map((line, index) => line.slice(cuts[index] as number)).join("\n");
  const first = cuts[0] ?? 0;
  const all = cuts.reduce((sum, cut) => sum + cut, 0);
  const start = Math.max(from, edit.start - first);
  return { text: edit.text.slice(0, from) + block + edit.text.slice(to), start, end: Math.max(start, edit.end - all) };
}

export function keyEdit(edit: Edit, key: string): Edit {
  if (key === "indent") return indented(edit);
  if (key === "dedent") return dedented(edit);
  if (key === "enter") return entered(edit);
  return inserted(edit, key);
}

export function placeOf(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, Math.max(0, Math.min(text.length, offset)));
  const line = before.split("\n").length;
  return { line, column: before.length - before.lastIndexOf("\n") };
}

export function lineCount(text: string): number {
  return text.split("\n").length;
}

export function errorLine(error: { line: number | null } | null, text: string): number | null {
  if (error === null || error.line === null || !Number.isInteger(error.line)) return null;
  return Math.min(lineCount(text), Math.max(1, error.line));
}

export function errorWords(error: { message: string; line: number | null }): string {
  const words = error.message.trim() === "" ? "The program stopped with an error." : error.message.trim();
  return error.line === null ? words : `Line ${error.line}: ${words}`;
}

export type SerialMark = { at: number; when: number };
export type Serial = { lines: string[]; dropped: number; open: boolean; marks: SerialMark[] };
export const serialLines = 200;
export const emptySerial: Serial = { lines: [], dropped: 0, open: false, marks: [] };

export function serialAdd(serial: Serial, text: string, dropped: number, most: number = serialLines): Serial {
  if (text === "" && dropped === 0) return serial;
  const lines = [...serial.lines];
  let open = serial.open;
  for (const piece of text.replace(/\r/g, "").split(/(\n)/)) {
    if (piece === "") continue;
    if (piece === "\n") {
      if (!open) lines.push("");
      open = false;
    } else if (open) lines[lines.length - 1] = `${lines[lines.length - 1] ?? ""}${piece}`.slice(0, 400);
    else {
      lines.push(piece.slice(0, 400));
      open = true;
    }
  }
  const over = Math.max(0, lines.length - most);
  const marks = over > 0 ? serial.marks.map((mark) => ({ ...mark, at: mark.at - over })).filter((mark) => mark.at >= 0) : serial.marks;
  return { lines: over > 0 ? lines.slice(over) : lines, dropped: serial.dropped + dropped + over, open, marks };
}

export function serialMark(serial: Serial, when: number): Serial {
  if (serial.lines.length === 0 && serial.marks.length === 0) return serial;
  const at = serial.lines.length;
  const kept = serial.marks.filter((mark) => mark.at !== at);
  return { ...serial, open: false, marks: [...kept, { at, when }] };
}

export function clockTime(when: number): string {
  const date = new Date(when);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

const builtins = ["print", "range", "len", "int", "str", "float", "abs", "min", "max", "round", "input", "True", "False", "None", "list", "dict", "bool", "sum", "enumerate", "zip", "isinstance", "type", "sorted", "tuple", "bytes", "bytearray", "chr", "ord", "hex", "bin", "any", "all", "map", "filter", "open", "divmod", "pow", "super", "object", "Exception"];
const modules: Readonly<Record<string, readonly string[]>> = {
  time: ["sleep", "sleep_ms", "sleep_us", "ticks_ms", "ticks_us", "ticks_cpu", "ticks_diff", "ticks_add", "time", "time_ns", "localtime", "mktime", "gmtime"],
  utime: ["sleep", "sleep_ms", "sleep_us", "ticks_ms", "ticks_us", "ticks_diff", "ticks_add", "time"],
  machine: ["Pin", "PWM", "ADC", "I2C", "SoftI2C", "SPI", "SoftSPI", "UART", "Timer", "RTC", "WDT", "freq", "reset", "soft_reset", "unique_id", "idle", "lightsleep", "deepsleep", "bootloader", "disable_irq", "enable_irq", "time_pulse_us"],
  math: ["sqrt", "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "degrees", "radians", "pi", "e", "floor", "ceil", "fabs", "pow", "exp", "log", "fmod", "modf", "copysign", "isnan", "isinf", "trunc", "frexp", "ldexp"],
  sys: ["stdin", "stdout", "stderr", "exit", "print_exception", "implementation", "platform", "version", "modules", "path", "argv", "maxsize", "byteorder"],
  select: ["poll", "POLLIN", "POLLOUT", "select"],
  neopixel: ["NeoPixel"],
  random: ["random", "randint", "randrange", "uniform", "choice", "getrandbits", "seed"],
  rp2: ["PIO", "StateMachine", "asm_pio", "bootsel_button", "Flash"],
};
const kinds: Readonly<Record<string, { name: string; names: readonly string[] }>> = {
  Pin: { name: "a Pin", names: ["value", "on", "off", "toggle", "high", "low", "init", "irq", "mode", "pull", "drive", "OUT", "IN", "PULL_UP", "PULL_DOWN", "OPEN_DRAIN", "IRQ_RISING", "IRQ_FALLING", "ALT"] },
  PWM: { name: "a PWM", names: ["freq", "duty_u16", "duty_ns", "init", "deinit"] },
  ADC: { name: "an ADC", names: ["read_u16", "CORE_TEMP"] },
  I2C: { name: "an I2C bus", names: ["scan", "readfrom", "readfrom_into", "writeto", "writevto", "readfrom_mem", "readfrom_mem_into", "writeto_mem", "start", "stop", "readinto", "write", "init"] },
  SoftI2C: { name: "an I2C bus", names: ["scan", "readfrom", "readfrom_into", "writeto", "writevto", "readfrom_mem", "readfrom_mem_into", "writeto_mem", "start", "stop", "readinto", "write", "init"] },
  NeoPixel: { name: "a NeoPixel strip", names: ["write", "fill", "n", "bpp", "timing"] },
  Timer: { name: "a Timer", names: ["init", "deinit", "PERIODIC", "ONE_SHOT"] },
  str: { name: "a piece of text (str)", names: ["format", "strip", "rstrip", "lstrip", "split", "rsplit", "join", "upper", "lower", "startswith", "endswith", "replace", "find", "rfind", "index", "count", "encode", "isdigit", "isalpha", "isspace", "center"] },
  list: { name: "a list", names: ["append", "pop", "insert", "remove", "extend", "index", "count", "sort", "reverse", "clear", "copy"] },
  dict: { name: "a dict", names: ["get", "keys", "values", "items", "pop", "update", "setdefault", "clear", "copy"] },
  bytes: { name: "bytes", names: ["decode", "hex", "find", "count", "startswith", "endswith", "split", "strip", "replace"] },
  bytearray: { name: "a bytearray", names: ["decode", "hex", "append", "extend", "find"] },
  int: { name: "a whole number (int)", names: ["to_bytes", "from_bytes"] },
  float: { name: "a number (float)", names: [] },
  NoneType: { name: "None", names: [] },
  module: { name: "that module", names: [] },
  poll: { name: "a poll", names: ["register", "unregister", "modify", "poll", "ipoll"] },
};
const fromMachine = ["Pin", "PWM", "ADC", "I2C", "SoftI2C", "Timer", "UART", "SPI"];

export function closeness(left: string, right: string): number {
  if (left === right) return 0;
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  if (a === b) return 0.5;
  let older: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? (older[j - 2] ?? 0) + 1 : Number.POSITIVE_INFINITY;
      next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1), swap));
    }
    older = row;
    row = next;
  }
  return row[b.length] ?? Number.POSITIVE_INFINITY;
}

export function nearest(word: string, choices: readonly string[]): string | null {
  if (word.length < 4) return null;
  const most = word.length >= 7 ? 2 : 1;
  let best: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let tied = false;
  for (const choice of new Set(choices)) {
    if (choice === word) continue;
    const score = closeness(word, choice);
    if (score > most) continue;
    if (score < bestScore) {
      best = choice;
      bestScore = score;
      tied = false;
    } else if (score === bestScore) tied = true;
  }
  return tied ? null : best;
}

export type CodeLine = { text: string; open: boolean; inside: boolean };

export function codeLines(code: string): CodeLine[] {
  const out: CodeLine[] = [];
  let quote: string | null = null;
  let text = "";
  let open = false;
  let inside = false;
  let index = 0;
  while (index <= code.length) {
    const letter = code[index];
    if (letter === undefined || letter === "\n") {
      if (quote !== null && quote.length === 1) {
        open = true;
        quote = null;
      }
      out.push({ text, open, inside });
      text = "";
      open = false;
      inside = quote !== null;
      index += 1;
      continue;
    }
    if (quote !== null) {
      if (letter === "\\") {
        if (code[index + 1] === "\n") {
          out.push({ text, open: false, inside });
          text = "";
          inside = true;
        }
        index += code[index + 1] === undefined ? 1 : 2;
      } else if (code.startsWith(quote, index)) {
        text += quote.length === 3 ? '""' : '"';
        index += quote.length;
        quote = null;
      } else index += 1;
      continue;
    }
    if (letter === "#") {
      while (index < code.length && code[index] !== "\n") index += 1;
      continue;
    }
    if (letter === '"' || letter === "'") {
      quote = code.startsWith(letter.repeat(3), index) ? letter.repeat(3) : letter;
      text += quote.length === 3 ? '""' : '"';
      index += quote.length;
      continue;
    }
    text += letter;
    index += 1;
  }
  return out;
}

function definedNames(code: string): string[] {
  const found = new Set<string>();
  const add = (list: string) => {
    for (const one of list.split(",")) {
      const name = /([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(one.replace(/\bas\b/, " ").replace(/=.*$/, "").replace(/[*()]/g, " ").trim())?.[1];
      if (name !== undefined) found.add(name);
    }
  };
  for (const { text } of codeLines(code)) {
    const line = text.trim();
    let match = /^([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)*)\s*(?:[-+*/%&|^]|\/\/|\*\*|<<|>>)?=(?!=)/.exec(line);
    if (match !== null) add(match[1] as string);
    match = /^(?:def|class)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\((.*)\))?/.exec(line);
    if (match !== null) {
      found.add(match[1] as string);
      if (line.startsWith("def") && match[2] !== undefined) add(match[2]);
    }
    match = /^import\s+(.+)$/.exec(line);
    if (match !== null) for (const one of (match[1] as string).split(",")) found.add((/\bas\s+(\w+)/.exec(one)?.[1] ?? one.trim().split(".")[0]) as string);
    match = /^from\s+\S+\s+import\s+\(?([^)]+)\)?$/.exec(line);
    if (match !== null) for (const one of (match[1] as string).split(",")) found.add((/\bas\s+(\w+)/.exec(one)?.[1] ?? one.trim()) as string);
    match = /^(?:async\s+)?for\s+(.+?)\s+in\b/.exec(line);
    if (match !== null) add(match[1] as string);
    match = /^global\s+(.+)$/.exec(line);
    if (match !== null) add(match[1] as string);
    for (const as of line.matchAll(/\b(?:except|with)\b.*?\bas\s+([A-Za-z_][A-Za-z0-9_]*)/g)) found.add(as[1] as string);
  }
  return [...found].filter((name) => name !== "");
}

function importedModules(code: string): Map<string, string> {
  const named = new Map<string, string>();
  for (const { text } of codeLines(code)) {
    const match = /^\s*import\s+(.+)$/.exec(text);
    if (match === null) continue;
    for (const one of (match[1] as string).split(",")) {
      const parts = /^\s*([\w.]+)(?:\s+as\s+(\w+))?\s*$/.exec(one);
      if (parts !== null) named.set((parts[2] ?? parts[1]) as string, parts[1] as string);
    }
  }
  return named;
}

function lineText(code: string, line: number | null): string {
  if (line === null) return "";
  return code.split("\n")[line - 1] ?? "";
}

const opener = /^\s*(if|elif|else|while|for|def|class|try|except|finally|with)\b/;

function syntaxWords(code: string, line: number | null): string {
  const where = line === null ? "a line" : `line ${line}`;
  const lines = codeLines(code);
  const here = line === null ? undefined : lines[line - 1];
  const before = line === null || line < 2 ? [] : here === undefined || here.text.trim() === "" || /^\s/.test(here.text) ? [line - 1] : [];
  const candidates = line === null ? [] : [line, ...before];
  for (const at of candidates) {
    const seen = lines[at - 1];
    if (seen === undefined || seen.inside) continue;
    const text = seen.text.trimEnd();
    if (opener.test(text) && !text.includes(":")) return `Line ${at} needs a \`:\` at the end: \`${lineText(code, at).replace(/\s+$/, "").trim()}:\``;
    if (/^\s*(if|elif|while)\b[^=!<>(]*[^=!<>(]=[^=]/.test(text)) return `Line ${at} uses \`=\` to compare. In an \`if\` or \`while\`, compare with \`==\`.`;
    if (seen.open) return `A quote on line ${at} isn't closed: text needs a quote at both ends.`;
  }
  let depth = 0;
  let openedAt = 0;
  const last = line ?? lines.length;
  for (let index = 0; index < Math.min(last, lines.length); index += 1) {
    const text = lines[index]?.text ?? "";
    for (const letter of text) {
      if ("([{".includes(letter)) {
        if (depth === 0) openedAt = index + 1;
        depth += 1;
      } else if (")]}".includes(letter)) depth -= 1;
    }
    if (depth < 0) return `Line ${index + 1} closes a bracket that was never opened.`;
  }
  if (depth > 0) {
    for (const { text } of lines.slice(last)) {
      for (const letter of text) {
        if ("([{".includes(letter)) depth += 1;
        else if (")]}".includes(letter)) depth -= 1;
        if (depth === 0) return `Something's wrong inside the bracket opened on line ${openedAt}. Look for a missing comma.`;
      }
    }
    return `A bracket opened on line ${openedAt} is never closed.`;
  }
  return `Python couldn't make sense of ${where}. Look for a missing \`:\`, bracket or quote, or a word spelt wrong.`;
}

function attributeWords(message: string, code: string, line: number | null): string | null {
  const found = /'(\w+)' object has no attribute '(\w+)'/.exec(message) ?? /type object '(\w+)' has no attribute '(\w+)'/.exec(message);
  if (found === null) return null;
  const kind = found[1] as string;
  const name = found[2] as string;
  const owner = new RegExp(`([A-Za-z_][A-Za-z0-9_]*)\\s*\\.\\s*${name}\\b`).exec(lineText(code, line))?.[1] ?? null;
  const imported = importedModules(code);
  const real = owner === null ? undefined : (imported.get(owner) ?? (modules[owner] !== undefined ? owner : undefined));
  const module = real !== undefined && modules[real] !== undefined ? real : null;
  if (kind === "module" || module !== null) {
    const guess = module === null ? null : nearest(name, modules[module] as readonly string[]);
    const place = module === null ? "that module" : owner === module ? `\`${module}\`` : `\`${owner}\` (${module})`;
    return guess === null ? `There's no \`${name}\` in ${place}.` : `There's no \`${name}\` in ${place}: did you mean \`${guess}\`?`;
  }
  const known = kinds[kind];
  const guess = nearest(name, known?.names ?? []);
  const what = known?.name ?? `a ${kind}`;
  if (kind === "NoneType") return `\`${owner ?? "That"}\` is None here, so it has no \`${name}\`. Something it came from gave back nothing.`;
  if (guess !== null) return `There's no \`${name}\` on ${what}: did you mean \`${guess}\`?`;
  const elsewhere = [...new Set(Object.entries(kinds).filter(([other, one]) => other !== kind && one.names.includes(name)).map(([, one]) => one.name))];
  if (elsewhere.length === 1) return `There's no \`${name}\` on ${what}. \`${name}\` is on ${elsewhere[0]}.`;
  return `There's no \`${name}\` on ${what}.`;
}

function nameWords(message: string, code: string, line: number | null): string | null {
  const name = /name '(\w+)' (?:isn't|is not) defined/.exec(message)?.[1];
  if (name === undefined) return null;
  if (modules[name] !== undefined) return `\`${name}\` isn't imported yet: add \`import ${name}\` at the top.`;
  if (fromMachine.includes(name)) return `\`${name}\` isn't imported yet: add \`from machine import ${name}\` at the top.`;
  const imported = [...importedModules(code).keys()];
  const dotted = new RegExp(`\\b${name}\\s*\\.`).test(lineText(code, line));
  const module = dotted ? imported.filter((one) => closeness(name, one) <= 1) : [];
  const guess = module.length === 1 && name.length >= 3 ? (module[0] as string) : nearest(name, [...definedNames(code), ...builtins]);
  if (guess !== null) return `There's no \`${name}\` here: did you mean \`${guess}\`?`;
  return `Python doesn't know \`${name}\` yet. Give it a value first (\`${name} = ...\`), or import it.`;
}

function typeWords(message: string): string {
  if (/positional arguments? but \d+ were given|takes \d+ positional|missing \d+ required|unexpected keyword|extra keyword|function doesn't take keyword/.test(message)) return "A call on this line has the wrong number of values in its brackets. Check what it expects.";
  if (/unsupported types? for __add__: '(str|int|float)', '(str|int|float)'/.test(message) || /can't convert '?\w+'? (?:object )?to str implicitly/.test(message)) return "You can't add text and a number. Turn the number into text first with `str(...)`.";
  if (/unsupported types? for/.test(message)) return "Those two kinds of value can't be used together like this.";
  const called = /'(\w+)' object (?:isn't|is not) callable/.exec(message)?.[1];
  if (called !== undefined) return `Something here is ${kinds[called]?.name ?? `a ${called}`}, and you can't call it with \`()\`. Is one name used for two things?`;
  if (/can't convert NoneType|NoneType/.test(message)) return "A value here is None: something gave back nothing where a value was needed.";
  if (/can't convert (\w+) to (int|float)/.test(message)) return "This needs a number, but got something else.";
  if (/object with buffer protocol required|can't convert to bytes/.test(message)) return "This needs bytes, like `b\"\\x00\"`, not a number or text.";
  return "A value of the wrong kind was used on this line.";
}

export type ErrorTalk = { plain: string | null; raw: string };

export function friendlyError(error: { line: number | null; message: string }, code: string): ErrorTalk {
  const raw = error.message.trim();
  const line = error.line;
  const type = /^(\w+(?:Error|Exception|Interrupt))\b:?\s*(.*)$/.exec(raw);
  if (type === null) return { plain: null, raw };
  const kind = type[1] as string;
  const rest = type[2] as string;
  let plain: string | null = null;
  if (kind === "NameError") plain = nameWords(rest, code, line);
  else if (kind === "AttributeError") plain = attributeWords(rest, code, line);
  else if (kind === "IndentationError") {
    if (/unexpected indent/.test(rest)) plain = `${line === null ? "A line" : `Line ${line}`} is pushed in further than Python expects. Line it up with the line above it.`;
    else if (/unindent|dedent/.test(rest)) plain = `${line === null ? "A line" : `Line ${line}`} doesn't line up with any line above it. Indents go in steps of 4 spaces.`;
    else plain = "The line after one ending in `:` must be pushed in. Tap ⇥ Tab at its start.";
  } else if (kind === "SyntaxError") plain = /indent/.test(rest) ? "The indents don't line up here. Indents go in steps of 4 spaces." : syntaxWords(code, line);
  else if (kind === "TypeError") plain = typeWords(rest);
  else if (kind === "OSError" && /\[Errno (5|19|110)\]|EIO|ENODEV|ETIMEDOUT/.test(rest)) plain = "The I2C device didn't answer. Check its SDA and SCL wires go to the pins your code names, that it has power and ground, and that the address is right.";
  else if (kind === "ImportError") {
    const name = /no module named '([\w.]+)'/.exec(rest)?.[1];
    if (name !== undefined) {
      const guess = nearest(name, Object.keys(modules));
      plain = guess === null ? `This Pico has no module called \`${name}\`.` : `There's no module called \`${name}\`: did you mean \`${guess}\`?`;
    } else plain = "Something in this import isn't on this Pico.";
  } else if (kind === "ZeroDivisionError") plain = "Something on this line was divided by zero.";
  else if (kind === "MemoryError") plain = "The Pico ran out of memory. Big lists or long strings are the usual cause.";
  else if (kind === "KeyboardInterrupt") plain = "The program was stopped.";
  return { plain, raw };
}

export function codeBits(words: string): { code: boolean; text: string }[] {
  return words.split("`").map((text, index) => ({ code: index % 2 === 1, text })).filter((bit) => bit.text !== "");
}
