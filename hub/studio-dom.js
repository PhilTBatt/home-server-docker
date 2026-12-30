// @ts-check
export class Thing {
  /** @param {string} name */
  constructor(name) {
    this.nodeName = name;
    this.localName = name;
    this.nodeType = name === "#text" ? 3 : 1;
    /** @type {Thing[]} */
    this.childNodes = [];
    /** @type {Record<string, any>} */
    this.attributes = {};
    /** @type {Record<string, (event: any) => void>} */
    this.heard = {};
    /** @type {Thing | null} */
    this.parentNode = null;
    this.data = "";
    this.dataset = {};
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {}, toggle() {} };
    this.isConnected = true;
    this.offsetWidth = 0;
    this.offsetHeight = 0;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get nextSibling() {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get parentElement() {
    return this.parentNode;
  }
  /** @returns {string} */
  get textContent() {
    return this.nodeType === 3 ? this.data : this.childNodes.map((one) => one.textContent).join("");
  }
  /** @param {Thing} child @param {Thing | null} before */
  insertBefore(child, before) {
    child.remove();
    this.childNodes.splice(before === null || before === undefined ? this.childNodes.length : this.childNodes.indexOf(before), 0, child);
    child.parentNode = this;
    return child;
  }
  /** @param {Thing} child */
  appendChild(child) {
    return this.insertBefore(child, null);
  }
  /** @param {Thing} child */
  removeChild(child) {
    child.remove();
  }
  remove() {
    const all = this.parentNode?.childNodes ?? [];
    if (all.includes(this)) all.splice(all.indexOf(this), 1);
    this.parentNode = null;
  }
  /** @param {string} name @param {any} value */
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  /** @param {string} name */
  removeAttribute(name) {
    delete this.attributes[name];
  }
  /** @param {string} name @param {(event: any) => void} work */
  addEventListener(name, work) {
    this.heard[name.toLowerCase()] = work;
  }
  removeEventListener() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 360, height: 640 };
  }
  getContext() {
    return null;
  }
  focus() {}
  blur() {}
  select() {}
  contains() {
    return true;
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  /** @param {(one: Thing) => boolean} wanted @returns {Thing | null} */
  find(wanted) {
    if (wanted(this)) return this;
    for (const one of this.childNodes) {
      const found = one.find(wanted);
      if (found !== null) return found;
    }
    return null;
  }
  /** @param {string} type @param {any} [target] */
  fire(type, target = this) {
    this.heard[type]?.call(this, { type, target, preventDefault() {}, stopPropagation() {} });
  }
}

export const listens = { addEventListener() {}, removeEventListener() {} };
const page = { ...listens, querySelector: () => null, visibilityState: "visible", activeElement: null, documentElement: new Thing("html"), body: new Thing("body"), createElement: (/** @type {string} */ name) => new Thing(name), createElementNS: (/** @type {string} */ _space, /** @type {string} */ name) => new Thing(name), createTextNode: (/** @type {string} */ text) => Object.assign(new Thing("#text"), { data: text }) };
/** @type {any} */
export const kept = new Map();
Object.assign(globalThis, { document: page, HTMLElement: Thing, history: { state: null, pushState() {}, back() {}, go() {} }, sessionStorage: { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => kept.set(key, value), removeItem: (/** @type {string} */ key) => kept.delete(key) } });
Object.assign(globalThis, { window: Object.assign(Object.create(globalThis), listens, { visualViewport: null, innerHeight: 640, devicePixelRatio: 1, setTimeout, setInterval: () => 0, clearTimeout, clearInterval() {} }), requestAnimationFrame: (/** @type {() => void} */ work) => setTimeout(work, 0), cancelAnimationFrame: clearTimeout });
