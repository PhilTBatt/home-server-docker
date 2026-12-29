// @ts-check

const voids = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** @type {Record<string, string>} */
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", middot: "·", times: "×", rsaquo: "›", lsaquo: "‹", hellip: "…" };

/**
 * @param {string} text
 * @returns {string}
 */
function decoded(text) {
  if (!text.includes("&")) return text;
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name.startsWith("#x")) return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    if (name.startsWith("#")) return String.fromCodePoint(Number(name.slice(1)));
    return entities[name] ?? whole;
  });
}

/** @type {Map<string, string>} */
const attributeNames = new Map();

/**
 * @param {string} name
 * @returns {string}
 */
function dataName(name) {
  const kept = attributeNames.get(name);
  if (kept !== undefined) return kept;
  const made = `data-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
  attributeNames.set(name, made);
  return made;
}

export class PageText {
  /** @param {string} data */
  constructor(data) {
    this.data = data;
    /** @type {PageElement | null} */
    this.parentElement = null;
  }

  get textContent() {
    return this.data;
  }
}

export class PageTarget {
  constructor() {
    /** @type {Map<string, { run: (event: any) => void, once: boolean, first: boolean }[]> | null} */
    this.listening = null;
  }

  /**
   * @param {string} type
   * @param {(event: any) => void} run
   * @param {{ once?: boolean, capture?: boolean } | boolean} [options]
   */
  addEventListener(type, run, options) {
    this.listening ??= new Map();
    const kept = this.listening.get(type) ?? [];
    if (!kept.some((one) => one.run === run)) this.listening.set(type, [...kept, { run, once: typeof options === "object" && options.once === true, first: options === true || (typeof options === "object" && options.capture === true) }]);
  }

  /**
   * @param {string} type
   * @param {(event: any) => void} run
   */
  removeEventListener(type, run) {
    this.listening?.set(type, (this.listening.get(type) ?? []).filter((one) => one.run !== run));
  }

  /**
   * @param {any} event
   * @param {boolean} [first]
   */
  heard(event, first = false) {
    event.currentTarget = this;
    const kept = this.listening?.get(event.type);
    if (kept === undefined) return;
    for (const one of kept.filter((one) => one.first === first)) {
      if (one.once) this.removeEventListener(event.type, one.run);
      one.run.call(this, event);
    }
  }

  /**
   * @param {any} event
   * @returns {boolean}
   */
  dispatchEvent(event) {
    event.target ??= this;
    this.heard(event, true);
    this.heard(event);
    return event.defaultPrevented !== true;
  }
}

/**
 * @param {string} type
 * @param {Record<string, unknown>} [more]
 * @returns {any}
 */
export function pageEvent(type, more = {}) {
  return {
    type,
    defaultPrevented: false,
    stopped: false,
    bubbles: true,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.stopped = true;
    },
    ...more,
  };
}

/** @type {Map<string, number>} */
const places = new Map();

/**
 * @param {readonly string[]} names
 * @returns {[number, number]}
 */
function marksOf(names) {
  /** @type {[number, number]} */
  const marks = [0, 0];
  for (const name of names) {
    const place = places.get(name) ?? places.size % 60;
    places.set(name, place);
    marks[place < 30 ? 0 : 1] |= 1 << place % 30;
  }
  return marks;
}

/**
 * @typedef {{ tag: string | null, id: string | null, classes: string[], attributes: { name: string, value: string | null }[], not: Simple[][], scope: boolean, checked: boolean, marks: [number, number] }} Simple
 * @typedef {{ how: " " | ">", simple: Simple }[]} Chain
 */

/**
 * @param {string} text
 * @returns {{ simple: Simple, rest: string }}
 */
function readSimple(text) {
  /** @type {Simple} */
  const simple = { tag: null, id: null, classes: [], attributes: [], not: [], scope: false, checked: false, marks: [0, 0] };
  let rest = text;
  for (;;) {
    const found = /^(?:(\*)|([a-z][a-z0-9-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|(:scope)|(:checked)|:not\(([^()]*)\))/i.exec(rest);
    if (found === null || found[0] === "") break;
    if (found[2] !== undefined) simple.tag = found[2].toUpperCase();
    if (found[3] !== undefined) simple.id = found[3];
    if (found[4] !== undefined) simple.classes.push(found[4]);
    if (found[5] !== undefined) simple.attributes.push({ name: found[5], value: found[6] ?? null });
    if (found[7] !== undefined) simple.scope = true;
    if (found[8] !== undefined) simple.checked = true;
    if (found[9] !== undefined) simple.not.push(found[9].split(",").map((one) => readSimple(one.trim()).simple));
    rest = rest.slice(found[0].length);
  }
  simple.marks = marksOf([...(simple.tag === null ? [] : [`<${simple.tag}`]), ...simple.attributes.map((one) => `[${one.name}`), ...simple.classes]);
  return { simple, rest };
}

/** @type {Map<string, Chain[]>} */
const selectors = new Map();
/** @type {Map<string, { names: string[], tidy: string, once: string }>} */
const splits = new Map();

/** @param {string} words */
function split(words) {
  const kept = splits.get(words);
  if (kept !== undefined) return kept;
  const names = words.split(/\s+/).filter((one) => one !== "");
  const made = { names, tidy: names.join(" "), once: [...new Set(names)].join(" ") };
  splits.set(words, made);
  return made;
}

/**
 * @param {string} selector
 * @returns {Chain[]}
 */
function readSelector(selector) {
  const kept = selectors.get(selector);
  if (kept !== undefined) return kept;
  const chains = chainsIn(selector);
  selectors.set(selector, chains);
  return chains;
}

/**
 * @param {string} selector
 * @returns {Chain[]}
 */
function chainsIn(selector) {
  return selector.split(/,(?![^()]*\))/).map((one) => {
    /** @type {Chain} */
    const chain = [];
    let rest = one.trim();
    /** @type {" " | ">"} */
    let how = " ";
    while (rest !== "") {
      const read = readSimple(rest);
      if (read.rest === rest) throw new Error(`can't read the selector "${selector}"`);
      chain.push({ how, simple: read.simple });
      const gap = /^\s*(>?)\s*/.exec(read.rest);
      how = gap?.[1] === ">" ? ">" : " ";
      rest = read.rest.slice(gap?.[0].length ?? 0);
    }
    return chain;
  });
}

class PageClasses {
  /** @param {PageElement} element */
  constructor(element) {
    this.element = element;
  }

  names() {
    return split(this.element.className).names;
  }

  /** @param {string} name */
  contains(name) {
    return this.names().includes(name);
  }

  /** @param {string[]} names */
  add(...names) {
    const now = split(this.element.className);
    this.element.className = names.every((one) => now.names.includes(one)) ? now.once : [...new Set([...now.names, ...names])].join(" ");
  }

  /** @param {string[]} names */
  remove(...names) {
    const now = split(this.element.className);
    this.element.className = names.some((one) => now.names.includes(one)) ? now.names.filter((one) => !names.includes(one)).join(" ") : now.tidy;
  }

  /**
   * @param {string} name
   * @param {boolean} [force]
   */
  toggle(name, force) {
    const on = force ?? !this.contains(name);
    if (on) this.add(name);
    else this.remove(name);
    return on;
  }
}

/** @type {any} */
const none = Object.freeze([]);

/**
 * @param {readonly string[]} names
 * @param {readonly string[]} values
 */
function attributesOf(names, values) {
  const [name, id] = ["class", "id"].map((one) => (names.includes(one) ? values[names.indexOf(one)] : undefined));
  const { names: classes } = split(name ?? "");
  return { names, values, id, classes, marks: marksOf([...names.map((one) => `[${one}`), ...classes]) };
}

/** @typedef {ReturnType<typeof attributesOf>} Attributes */

const bare = attributesOf(none, none);

class PageAttributes {
  /** @type {Attributes} */
  #now = bare;

  /** @param {PageElement} element */
  constructor(element) {
    this.element = element;
  }

  /** @param {Attributes} now */
  start(now) {
    this.#now = now;
    this.element.mark(now.marks);
    if (now.id !== undefined) this.element.ownerDocument.named(now.id).add(this.element);
  }

  /** @param {PageAttributes} from */
  copy(from) {
    this.start(from.#now);
  }

  get classes() {
    return this.#now.classes;
  }

  get size() {
    return this.#now.names.length;
  }

  /** @param {string} name */
  has(name) {
    return this.#now.names.includes(name);
  }

  /** @param {string} name */
  get(name) {
    const at = this.#now.names.indexOf(name);
    return at === -1 ? undefined : this.#now.values[at];
  }

  /**
   * @param {string} name
   * @param {string} value
   */
  set(name, value) {
    if (name === "id") this.element.ownerDocument.named(value).add(this.element);
    const { names, values } = this.#now;
    const at = names.indexOf(name);
    if (at !== -1 && values[at] === value) return this;
    this.#now = at === -1 ? attributesOf([...names, name], [...values, value]) : attributesOf(names, values.with(at, value));
    this.element.mark(this.#now.marks);
    return this;
  }

  /** @param {string} name */
  delete(name) {
    const { names, values } = this.#now;
    const at = names.indexOf(name);
    if (at === -1) return false;
    this.#now = attributesOf(names.toSpliced(at, 1), values.toSpliced(at, 1));
    return true;
  }

  keys() {
    return this.#now.names.values();
  }

  values() {
    return this.#now.values.values();
  }

  entries() {
    const { names, values } = this.#now;
    return names.map((name, at) => /** @type {[string, string]} */ ([name, values[at]])).values();
  }

  [Symbol.iterator]() {
    return this.entries();
  }
}

export class PageElement extends PageTarget {
  /** @type {Record<string, any> | undefined} */
  #style;
  /** @type {Record<string, string | undefined> | undefined} */
  #dataset;
  /** @type {PageClasses | undefined} */
  #classList;
  /** @type {{ left: number, top: number, width: number, height: number } | undefined} */
  #box;

  /**
   * @param {string} tag
   * @param {PageDocument} page
   */
  constructor(tag, page) {
    super();
    this.tagName = tag.toUpperCase();
    this.ownerDocument = page;
    this.attributes = new PageAttributes(this);
    /** @type {(PageElement | PageText)[]} */
    this.childNodes = none;
    /** @type {PageElement | null} */
    this.parentElement = null;
    /** @type {string | null} */
    this.typed = null;
    /** @type {boolean | null} */
    this.ticked = null;
    const [low, high] = marksOf([`<${this.tagName}`]);
    this.low = low;
    this.high = high;
  }

  /** @param {readonly [number, number]} marks */
  mark([low, high]) {
    for (let one = /** @type {PageElement | null} */ (this); one !== null; one = one.parentElement) {
      if ((one.low & low) === low && (one.high & high) === high) return;
      one.low |= low;
      one.high |= high;
    }
  }

  /** @param {Chain[]} chains */
  mayHold(chains) {
    for (const chain of chains) {
      const [low, high] = chain[chain.length - 1]?.simple.marks ?? [0, 0];
      if ((this.low & low) === low && (this.high & high) === high) return true;
    }
    return false;
  }

  get box() {
    return (this.#box ??= { left: 0, top: 0, width: 0, height: 0 });
  }

  set box(value) {
    this.#box = value;
  }

  /** @returns {Record<string, any>} */
  get style() {
    return (this.#style ??= {
      transform: "",
      setProperty(/** @type {string} */ name, /** @type {string} */ value) {
        this[name] = value;
      },
      removeProperty(/** @type {string} */ name) {
        delete this[name];
      },
    });
  }

  get dataset() {
    const element = this;
    return (this.#dataset ??= new Proxy(/** @type {Record<string, string | undefined>} */ ({}), {
      get: (_, name) => (typeof name === "string" ? element.attributes.get(dataName(name)) : undefined),
      set: (_, name, value) => {
        element.attributes.set(dataName(String(name)), String(value));
        return true;
      },
      deleteProperty: (_, name) => {
        element.attributes.delete(dataName(String(name)));
        return true;
      },
      has: (_, name) => element.attributes.has(dataName(String(name))),
    }));
  }

  get classList() {
    return (this.#classList ??= new PageClasses(this));
  }

  get id() {
    return this.attributes.get("id") ?? "";
  }

  set id(value) {
    this.attributes.set("id", value);
  }

  get className() {
    return this.attributes.get("class") ?? "";
  }

  set className(value) {
    this.attributes.set("class", value);
  }

  /** @returns {PageElement | null} */
  get nextElementSibling() {
    const beside = this.parentElement?.children ?? [];
    return beside[beside.indexOf(this) + 1] ?? null;
  }

  get children() {
    return /** @type {PageElement[]} */ (this.childNodes.filter((one) => one instanceof PageElement));
  }

  get firstElementChild() {
    return this.children[0] ?? null;
  }

  get isConnected() {
    return this.ownerDocument.documentElement.contains(this);
  }

  /** @returns {string} */
  get textContent() {
    return this.childNodes.map((one) => one.textContent).join("");
  }

  set textContent(text) {
    this.replaceChildren(...(text === "" || text === null ? [] : [String(text)]));
  }

  /** @param {string} html */
  set innerHTML(html) {
    this.replaceChildren();
    grow(this, shapeOf(html), this.ownerDocument);
  }

  /** @returns {string} */
  get value() {
    if (this.typed !== null) return this.typed;
    if (this.tagName === "TEXTAREA") return this.textContent;
    if (this.tagName === "SELECT") return (this.options.find((one) => one.selected) ?? this.options[0])?.value ?? "";
    if (this.tagName === "OPTION") return this.attributes.get("value") ?? this.textContent;
    return this.attributes.get("value") ?? (this.type === "radio" || this.type === "checkbox" ? "on" : "");
  }

  set value(value) {
    if (this.tagName === "SELECT") {
      for (const one of this.options) one.selected = one.value === String(value);
      return;
    }
    if (this.tagName === "OPTION") this.attributes.set("value", String(value));
    else this.typed = String(value);
  }

  get type() {
    return this.attributes.get("type") ?? (this.tagName === "BUTTON" ? "submit" : this.tagName === "INPUT" ? "text" : "");
  }

  set type(value) {
    this.attributes.set("type", value);
  }

  get checked() {
    return this.ticked ?? this.attributes.has("checked");
  }

  set checked(value) {
    this.ticked = value;
    if (value && this.type === "radio") for (const one of this.ownerDocument.querySelectorAll(`input[name="${this.attributes.get("name") ?? ""}"]`)) if (one !== this) one.ticked = false;
  }

  get selected() {
    return this.ticked ?? this.attributes.has("selected");
  }

  set selected(value) {
    this.ticked = value;
  }

  get options() {
    return this.querySelectorAll("option");
  }

  get elements() {
    return this.querySelectorAll("input, select, textarea, button");
  }

  get open() {
    return this.attributes.has("open");
  }

  set open(value) {
    const was = this.open;
    this.toggleAttribute("open", value);
    if (this.tagName === "DETAILS" && was !== value) this.dispatchEvent(pageEvent("toggle", { bubbles: false }));
  }

  /** @param {(PageElement | PageText | string)[]} nodes */
  taken(nodes) {
    /** @type {(PageElement | PageText)[]} */
    const taken = [];
    for (const one of nodes) {
      for (const each of one instanceof PageElement && one.tagName === "FRAGMENT" ? one.childNodes : [one]) {
        const node = typeof each === "string" || typeof each === "number" ? new PageText(String(each)) : each;
        if (node instanceof PageElement) {
          node.remove();
          this.mark([node.low, node.high]);
        }
        node.parentElement = this;
        taken.push(node);
      }
    }
    return taken;
  }

  /** @param {(PageElement | PageText | string)[]} nodes */
  append(...nodes) {
    const taken = this.taken(nodes);
    this.childNodes = [...this.childNodes, ...taken];
  }

  /** @param {(PageElement | PageText | string)[]} nodes */
  prepend(...nodes) {
    const taken = this.taken(nodes);
    this.childNodes = [...taken, ...this.childNodes];
  }

  /** @param {PageElement} node */
  appendChild(node) {
    this.append(node);
    return node;
  }

  /** @param {(PageElement | PageText | string)[]} nodes */
  replaceChildren(...nodes) {
    for (const one of this.childNodes) one.parentElement = null;
    this.childNodes = none;
    this.append(...nodes);
    for (const one of this.ownerDocument.watchers) one.changed(this);
  }

  /** @param {(PageElement | PageText | string)[]} nodes */
  before(...nodes) {
    this.beside(0, nodes);
  }

  /** @param {(PageElement | PageText | string)[]} nodes */
  after(...nodes) {
    this.beside(1, nodes);
  }

  /**
   * @param {number} past
   * @param {(PageElement | PageText | string)[]} nodes
   */
  beside(past, nodes) {
    const parent = this.parentElement;
    if (parent === null) return;
    const taken = parent.taken(nodes);
    const at = parent.childNodes.indexOf(this) + past;
    parent.childNodes = [...parent.childNodes.slice(0, at), ...taken, ...parent.childNodes.slice(at)];
  }

  remove() {
    const parent = this.parentElement;
    if (parent === null) return;
    if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
    parent.childNodes = parent.childNodes.filter((one) => one !== this);
    this.parentElement = null;
  }

  /** @param {unknown} other */
  contains(other) {
    for (let one = /** @type {PageElement | null} */ (other instanceof PageElement ? other : null); one !== null; one = one.parentElement) if (one === this) return true;
    return false;
  }

  /** @param {string} name */
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  /**
   * @param {string} name
   * @param {unknown} value
   */
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  /** @param {string} name */
  removeAttribute(name) {
    this.attributes.delete(name);
  }

  /** @param {string} name */
  hasAttribute(name) {
    return this.attributes.has(name);
  }

  /**
   * @param {string} name
   * @param {boolean} [force]
   */
  toggleAttribute(name, force) {
    const on = force ?? !this.attributes.has(name);
    if (on) this.attributes.set(name, this.attributes.get(name) ?? "");
    else this.attributes.delete(name);
    return on;
  }

  /**
   * @param {Simple} simple
   * @param {PageElement | null} scope
   * @returns {boolean}
   */
  fits(simple, scope) {
    if (simple.scope && this !== scope) return false;
    if (simple.tag !== null && this.tagName !== simple.tag) return false;
    if (simple.id !== null && this.id !== simple.id) return false;
    for (const name of simple.classes) if (!this.attributes.classes.includes(name)) return false;
    for (const one of simple.attributes) {
      if (!this.attributes.has(one.name) || (one.value !== null && this.attributes.get(one.name) !== one.value)) return false;
    }
    if (simple.checked && !this.checked && !this.selected) return false;
    for (const some of simple.not) for (const one of some) if (this.fits(one, scope)) return false;
    return true;
  }

  /**
   * @param {Chain} chain
   * @param {PageElement | null} scope
   * @param {number} [at]
   * @returns {boolean}
   */
  fitsChain(chain, scope, at = chain.length - 1) {
    if (at < 0 || !this.fits(chain[at].simple, scope)) return false;
    if (at === 0) return true;
    for (let one = this.parentElement; one !== null; one = one.parentElement) {
      if (one.fitsChain(chain, scope, at - 1)) return true;
      if (chain[at].how === ">") return false;
    }
    return false;
  }

  /**
   * @param {Chain[]} chains
   * @param {PageElement | null} scope
   */
  fitsAny(chains, scope) {
    for (const chain of chains) if (this.fitsChain(chain, scope)) return true;
    return false;
  }

  /** @param {string} selector */
  matches(selector) {
    return this.fitsAny(readSelector(selector), this);
  }

  /**
   * @param {string} selector
   * @returns {PageElement | null}
   */
  closest(selector) {
    for (let one = /** @type {PageElement | null} */ (this); one !== null; one = one.parentElement) if (one.matches(selector)) return one;
    return null;
  }

  /**
   * @param {string} id
   * @returns {PageElement | null}
   */
  withId(id) {
    for (const one of this.childNodes) {
      if (!(one instanceof PageElement)) continue;
      const found = one.id === id ? one : one.withId(id);
      if (found !== null) return found;
    }
    return null;
  }

  /**
   * @param {string} selector
   * @returns {PageElement[]}
   */
  querySelectorAll(selector) {
    /** @type {PageElement[]} */
    const all = [];
    this.everyOf(readSelector(selector), this, all);
    return all;
  }

  /**
   * @param {Chain[]} chains
   * @param {PageElement} scope
   * @param {PageElement[]} all
   */
  everyOf(chains, scope, all) {
    for (const one of this.childNodes) {
      if (!(one instanceof PageElement) || !one.mayHold(chains)) continue;
      if (one.fitsAny(chains, scope)) all.push(one);
      if (one.childNodes.length > 0) one.everyOf(chains, scope, all);
    }
  }

  /**
   * @param {Chain[]} chains
   * @param {PageElement} scope
   * @returns {PageElement | null}
   */
  firstOf(chains, scope) {
    for (const one of this.childNodes) {
      if (!(one instanceof PageElement) || !one.mayHold(chains)) continue;
      const found = one.fitsAny(chains, scope) ? one : one.firstOf(chains, scope);
      if (found !== null) return found;
    }
    return null;
  }

  /**
   * @param {string} selector
   * @returns {PageElement | null}
   */
  querySelector(selector) {
    return this.firstOf(readSelector(selector), this);
  }

  /**
   * @param {any} event
   * @returns {boolean}
   */
  dispatchEvent(event) {
    event.target ??= this;
    /** @type {PageTarget[]} */
    const way = [];
    for (let one = /** @type {PageElement | null} */ (this); one !== null; one = one.parentElement) way.unshift(one);
    for (const one of [this.ownerDocument, ...way]) {
      one.heard(event, true);
      if (event.stopped) return !event.defaultPrevented;
    }
    for (let one = /** @type {PageElement | null} */ (this); one !== null; one = event.bubbles === false ? null : one.parentElement) {
      one.heard(event);
      if (event.stopped) return !event.defaultPrevented;
    }
    if (event.bubbles !== false) this.ownerDocument.heard(event);
    return !event.defaultPrevented;
  }

  click() {
    if (this.attributes.has("disabled")) return;
    if (this.tagName === "INPUT" && this.type === "checkbox") this.checked = !this.checked;
    if (this.tagName === "INPUT" && this.type === "radio") this.checked = true;
    const went = this.dispatchEvent(pageEvent("click"));
    if (!went) return;
    if (this.tagName === "BUTTON" && this.type === "submit") this.closest("form")?.dispatchEvent(pageEvent("submit"));
    if (this.tagName === "SUMMARY" && this.parentElement?.tagName === "DETAILS") this.parentElement.open = !this.parentElement.open;
    const href = this.tagName === "A" ? this.getAttribute("href") : null;
    if (href !== null && href.startsWith("#")) this.ownerDocument.defaultView.location.hash = href;
  }

  requestSubmit() {
    this.dispatchEvent(pageEvent("submit"));
  }

  focus() {
    if (!this.attributes.has("disabled") && this.isConnected) this.ownerDocument.activeElement = this;
  }

  blur() {
    if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body;
  }

  reset() {
    for (const one of this.elements) {
      one.typed = null;
      one.ticked = null;
    }
  }

  showModal() {
    if (this.open) throw new Error("the dialog is already open");
    /** @type {PageElement | null} */
    this.focusedBefore = this.ownerDocument.activeElement;
    this.attributes.set("open", "");
    for (const one of this.ownerDocument.watchers) one.attributed(this, "open");
    (this.querySelector("[autofocus]") ?? this.querySelector("button, input, select, textarea, a") ?? this).focus();
  }

  close() {
    if (!this.open) return;
    this.attributes.delete("open");
    for (const one of this.ownerDocument.watchers) one.attributed(this, "open");
    this.focusedBefore?.focus();
    queueMicrotask(() => this.dispatchEvent(pageEvent("close", { bubbles: false })));
  }

  select() {}

  get content() {
    const inside = this.ownerDocument.createElement("fragment");
    inside.childNodes = this.childNodes;
    inside.mark([this.low, this.high]);
    return inside;
  }

  /**
   * @param {boolean} [deep]
   * @returns {PageElement}
   */
  cloneNode(deep = false) {
    const copy = this.ownerDocument.createElement(this.tagName.toLowerCase());
    copy.attributes.copy(this.attributes);
    if (deep) copy.append(...this.childNodes.map((one) => (one instanceof PageElement ? one.cloneNode(true) : new PageText(one.data))));
    return copy;
  }

  scrollIntoView() {
    this.ownerDocument.scrolledInto = this;
  }

  setPointerCapture() {}

  releasePointerCapture() {}

  getBoundingClientRect() {
    return { ...this.box, right: this.box.left + this.box.width, bottom: this.box.top + this.box.height };
  }

  get clientWidth() {
    return this.box.width;
  }

  load() {}

  async play() {}

  pause() {}
}

for (const name of ["hidden", "disabled", "required", "readOnly", "multiple", "muted", "spellcheck"]) {
  const attribute = name.toLowerCase();
  Object.defineProperty(PageElement.prototype, name, {
    get() {
      return this.attributes.has(attribute);
    },
    set(value) {
      this.toggleAttribute(attribute, Boolean(value));
    },
  });
}

for (const name of ["name", "href", "src", "alt", "title", "placeholder", "min", "max", "step", "htmlFor", "rel", "target", "tabIndex", "maxLength", "autocomplete", "loading", "inputMode", "pattern"]) {
  const attribute = name === "htmlFor" ? "for" : name.toLowerCase();
  Object.defineProperty(PageElement.prototype, name, {
    get() {
      return this.attributes.get(attribute) ?? "";
    },
    set(value) {
      this.attributes.set(attribute, String(value));
    },
  });
}

/** @typedef {{ tag: string, attributes: Attributes, inside: (Shape | string)[], around: Shape | null }} Shape */

/**
 * @param {string} html
 * @returns {Shape}
 */
export function shapeOf(html) {
  /** @type {Shape} */
  const whole = { tag: "", attributes: bare, inside: [], around: null };
  let at = whole;
  for (const found of html.matchAll(/<!--[^]*?-->|<!doctype[^>]*>|<\/([a-z0-9]+)\s*>|<([a-z0-9]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|[^<]+/gi)) {
    const [words, closing, opening, attributes, closed] = found;
    if (closing !== undefined) {
      const tag = closing.toUpperCase();
      for (let one = at; one.around !== null; one = one.around) {
        if (one.tag !== tag) continue;
        at = one.around;
        break;
      }
      continue;
    }
    if (opening !== undefined) {
      /** @type {Map<string, string>} */
      const given = new Map();
      for (const [, name, quoted, single, bare] of (attributes ?? "").matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) given.set(name, decoded(quoted ?? single ?? bare ?? ""));
      /** @type {Shape} */
      const made = { tag: opening.toUpperCase(), attributes: given.size === 0 ? bare : attributesOf([...given.keys()], [...given.values()]), inside: [], around: at };
      at.inside.push(made);
      if (!voids.has(opening.toLowerCase()) && closed !== "/") at = made;
      continue;
    }
    if (!words.startsWith("<!")) at.inside.push(decoded(words));
  }
  return whole;
}

/**
 * @param {PageElement} into
 * @param {Shape} shape
 * @param {PageDocument} page
 */
function grow(into, shape, page) {
  into.childNodes = shape.inside.length === 0 ? none : shape.inside.map((one) => {
    const made = typeof one === "string" ? new PageText(one) : page.createElement(one.tag);
    if (typeof one !== "string") {
      /** @type {PageElement} */ (made).attributes.start(one.attributes);
      grow(/** @type {PageElement} */ (made), one, page);
      into.mark([/** @type {PageElement} */ (made).low, /** @type {PageElement} */ (made).high]);
    }
    made.parentElement = into;
    return made;
  });
}

/** @type {Map<string, Shape>} */
const shapes = new Map();

export class PageWatcher {
  /** @param {(changes: { target: PageElement }[]) => void} run */
  constructor(run) {
    this.run = run;
    /** @type {PageElement[]} */
    this.watched = [];
    /** @type {{ childList?: boolean, attributes?: boolean, attributeFilter?: string[] }} */
    this.how = {};
  }

  /** @param {PageElement} target @param {{ childList?: boolean, attributes?: boolean, attributeFilter?: string[] }} [how] */
  observe(target, how = {}) {
    this.how = how;
    this.watched.push(target);
    target.ownerDocument.watchers.add(this);
  }

  /** @param {PageElement} target */
  changed(target) {
    if (this.how.attributes === true && this.how.childList !== true) return;
    if (this.watched.some((one) => one.contains(target))) queueMicrotask(() => this.run([{ target }]));
  }

  /** @param {PageElement} target @param {string} name */
  attributed(target, name) {
    if (this.how.attributes !== true || this.how.attributeFilter?.includes(name) === false) return;
    if (this.watched.some((one) => one.contains(target))) queueMicrotask(() => this.run([{ target }]));
  }
}

export class PageDocument extends PageTarget {
  /**
   * @param {string} html
   * @param {any} view
   */
  constructor(html, view) {
    super();
    this.hidden = false;
    this.defaultView = view;
    /** @type {Set<PageWatcher>} */
    this.watchers = new Set();
    /** @type {Map<string, PageElement>} */
    this.found = new Map();
    /** @type {Map<string, Set<PageElement>>} */
    this.ids = new Map();
    /** @type {PageElement | null} */
    this.scrolledInto = null;
    /** @type {PageElement | null} */
    this.fullscreenElement = null;
    const root = new PageElement("root", this);
    this.documentElement = root;
    const shape = shapes.get(html) ?? shapeOf(html);
    shapes.set(html, shape);
    grow(root, shape, this);
    this.documentElement = root.querySelector("html") ?? root;
    this.documentElement.parentElement = null;
    this.body = root.querySelector("body") ?? this.documentElement;
    /** @type {PageElement} */
    this.activeElement = this.body;
  }

  /**
   * @param {string} id
   * @returns {Set<PageElement>}
   */
  named(id) {
    const some = this.ids.get(id) ?? new Set();
    this.ids.set(id, some);
    return some;
  }

  /** @param {string} tag */
  createElement(tag) {
    return new PageElement(tag, this);
  }

  /**
   * @param {string} _space
   * @param {string} tag
   */
  createElementNS(_space, tag) {
    return new PageElement(tag, this);
  }

  /** @param {string} text */
  createTextNode(text) {
    return new PageText(text);
  }

  /** @param {string} id */
  getElementById(id) {
    const kept = this.found.get(id);
    if (kept !== undefined && kept.id === id && kept.isConnected) return kept;
    const some = id === "" ? [] : [...this.named(id)].filter((one) => one.id === id && one !== this.documentElement && one.isConnected);
    const found = id === "" || some.length > 1 ? this.documentElement.withId(id) : (some[0] ?? null);
    if (found !== null) this.found.set(id, found);
    return found;
  }

  /**
   * @param {string} selector
   * @returns {PageElement | null | undefined}
   */
  under(selector) {
    const chains = readSelector(selector);
    const id = chains.length === 1 ? chains[0][0]?.simple.id : null;
    if (id === null || id === undefined || id === "") return undefined;
    const some = [...this.named(id)].filter((one) => one.id === id && one.isConnected);
    return some.length > 1 ? undefined : (some[0] ?? null);
  }

  /**
   * @param {string} selector
   * @returns {PageElement[]}
   */
  querySelectorAll(selector) {
    const top = this.under(selector);
    if (top === undefined || top === this.documentElement) return this.documentElement.querySelectorAll(selector);
    const chains = readSelector(selector);
    if (top === null) return [];
    if (chains[0].length === 1) return top.fitsAny(chains, this.documentElement) ? [top] : [];
    /** @type {PageElement[]} */
    const all = [];
    top.everyOf(chains, this.documentElement, all);
    return all;
  }

  /**
   * @param {string} selector
   * @returns {PageElement | null}
   */
  querySelector(selector) {
    const top = this.under(selector);
    if (top === undefined || top === this.documentElement) return this.documentElement.querySelector(selector);
    const chains = readSelector(selector);
    if (top === null) return null;
    if (chains[0].length === 1) return top.fitsAny(chains, this.documentElement) ? top : null;
    return top.firstOf(chains, this.documentElement);
  }
}
