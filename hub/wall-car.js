// @ts-check

export const turnMs = 60_000;
export const betweenMs = 33;
export const slowMs = 90;
export const slowLooks = 12;
export const files = /** @type {const} */ ({ shape: "/pictures/car.bin", skin: "/pictures/car-skin.webp", still: "/pictures/car-still.webp" });
const from = -0.78;
const tilt = 0.55;
const mostPoints = 65_535;

const corners = "attribute vec3 a;attribute vec2 t;uniform vec2 r;uniform float w;varying vec2 v;void main(){vec3 q=a*8.19175;q.z-=1.5;float c=cos(r.x),s=sin(r.x);vec3 b=vec3(c*q.x-s*q.y,s*q.x+c*q.y,q.z);float C=cos(r.y),S=sin(r.y);float y=b.z*C+b.y*S,z=b.y*C-b.z*S;float k=1./(1.+z*.022);v=t;gl_Position=vec4(b.x*k/w*.175,y*k*.175,z*.03,1.);}";
const skin = "precision mediump float;uniform sampler2D s;varying vec2 v;void main(){gl_FragColor=vec4(texture2D(s,v).rgb,1.);}";

/** @typedef {{ places: Int16Array, skinned: Uint16Array, faces: Uint16Array }} Shape */
/** @typedef {{ draw: (yaw: number) => boolean, end: () => void }} Drawer */
/**
 * @typedef {{
 *   now: () => number, frame: (run: () => void) => number, unframe: (id: number) => void,
 *   shape: () => Promise<ArrayBuffer>, skin: () => Promise<any>, drawer: (canvas: HTMLCanvasElement, shape: Shape, skin: any) => Drawer | null,
 * }} CarParts
 */

/** @param {ArrayBuffer} bytes @returns {Shape | null} */
export function readShape(bytes) {
  if (bytes.byteLength < 8) return null;
  const head = new DataView(bytes);
  const points = head.getUint32(0, true);
  const corner = head.getUint32(4, true);
  const pad = (4 - ((points * 10) % 4)) % 4;
  if (points === 0 || points > mostPoints || corner === 0 || corner % 3 !== 0 || bytes.byteLength !== 8 + points * 10 + pad + corner * 2) return null;
  const faces = new Uint16Array(bytes.slice(8 + points * 10 + pad));
  if (faces.some((one) => one >= points)) return null;
  return { places: new Int16Array(bytes.slice(8, 8 + points * 6)), skinned: new Uint16Array(bytes.slice(8 + points * 6, 8 + points * 10)), faces };
}

/** @param {WebGLRenderingContext} g */
const letGo = (g) => void g.getExtension("WEBGL_lose_context")?.loseContext();

/** @param {WebGLRenderingContext} g @param {HTMLCanvasElement} canvas @param {Shape} shape @param {any} picture @returns {Drawer | null} */
function setUp(g, canvas, shape, picture) {
  const program = g.createProgram();
  if (program === null) return null;
  for (const [kind, words] of /** @type {[number, string][]} */ ([[g.VERTEX_SHADER, corners], [g.FRAGMENT_SHADER, skin]])) {
    const shader = g.createShader(kind);
    if (shader === null) return null;
    g.shaderSource(shader, words);
    g.compileShader(shader);
    g.attachShader(program, shader);
  }
  g.linkProgram(program);
  if (g.getProgramParameter(program, g.LINK_STATUS) !== true) return null;
  g.useProgram(program);
  for (const [name, data, each, kind] of /** @type {[string, Int16Array | Uint16Array, number, number][]} */ ([["a", shape.places, 3, g.SHORT], ["t", shape.skinned, 2, g.UNSIGNED_SHORT]])) {
    const at = g.getAttribLocation(program, name);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, /** @type {any} */ (data), g.STATIC_DRAW);
    g.enableVertexAttribArray(at);
    g.vertexAttribPointer(at, each, kind, true, 0, 0);
  }
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ELEMENT_ARRAY_BUFFER, /** @type {any} */ (shape.faces), g.STATIC_DRAW);
  g.enable(g.DEPTH_TEST);
  g.bindTexture(g.TEXTURE_2D, g.createTexture());
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, 1);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, picture);
  for (const [key, value] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, key, value);
  const turned = g.getUniformLocation(program, "r");
  g.uniform1f(g.getUniformLocation(program, "w"), canvas.width / canvas.height);
  g.viewport(0, 0, canvas.width, canvas.height);
  g.clearColor(0, 0, 0, 0);
  return {
    draw(yaw) {
      if (g.isContextLost()) return false;
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      g.uniform2f(turned, yaw, tilt);
      g.drawElements(g.TRIANGLES, shape.faces.length, g.UNSIGNED_SHORT, 0);
      return true;
    },
    end: () => letGo(g),
  };
}

/** @param {HTMLCanvasElement} canvas @param {Shape} shape @param {any} picture @returns {Drawer | null} */
export function drawerOn(canvas, shape, picture) {
  const g = /** @type {WebGLRenderingContext | null} */ (canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true }));
  if (g === null) return null;
  /** @type {Drawer | null} */
  let made = null;
  try {
    made = setUp(g, canvas, shape, picture);
  } finally {
    if (made === null) letGo(g);
  }
  return made;
}

/** @type {CarParts} */
const ownParts = {
  now: () => performance.now(),
  frame: (run) => requestAnimationFrame(run),
  unframe: (id) => cancelAnimationFrame(id),
  async shape() {
    const answer = await fetch(files.shape);
    if (!answer.ok) throw new Error("no shape");
    return answer.arrayBuffer();
  },
  skin: () => new Promise((done, failed) => {
    const picture = new Image();
    picture.onload = () => done(picture);
    picture.onerror = failed;
    picture.src = files.skin;
  }),
  drawer: drawerOn,
};

/** @param {HTMLElement} host @param {{ calm?: boolean, parts?: CarParts }} [how] */
export function createCar(host, { calm = false, parts = ownParts } = {}) {
  /** @type {HTMLElement | null} */
  let box = null;
  /** @type {Drawer | null} */
  let drawer = null;
  let frame = 0;
  let turn = 0;

  const standStill = () => {
    drawer?.end();
    drawer = null;
    if (box === null) return;
    const picture = document.createElement("img");
    picture.setAttribute("alt", "");
    picture.setAttribute("src", files.still);
    picture.className = "drv-car-still";
    box.replaceChildren(picture);
  };

  /** @param {number} asked */
  const spin = async (asked) => {
    try {
      const [bytes, picture] = await Promise.all([parts.shape(), parts.skin()]);
      if (asked !== turn || box === null) return;
      const shape = readShape(bytes);
      if (shape === null) return standStill();
      const canvas = document.createElement("canvas");
      Object.assign(canvas, { width: 1280, height: 800 });
      canvas.className = "drv-car-turning";
      drawer = parts.drawer(canvas, shape, picture);
      if (drawer === null || !drawer.draw(from)) return standStill();
      box.replaceChildren(canvas);
    } catch {
      if (asked === turn) standStill();
      return;
    }
    const began = parts.now();
    let drawn = began;
    let slow = 0;
    const step = () => {
      frame = 0;
      if (asked !== turn || drawer === null) return;
      const now = parts.now();
      const gone = now - drawn;
      if (gone >= betweenMs) {
        drawn = now;
        slow = gone > slowMs ? slow + 1 : 0;
        if (!drawer.draw(from + ((now - began) / turnMs) * Math.PI * 2)) return standStill();
        if (slow >= slowLooks) return standStill();
      }
      frame = parts.frame(step);
    };
    frame = parts.frame(step);
  };

  return {
    /** @param {boolean} now */
    calm(now) {
      if (now === calm) return;
      calm = now;
      if (!calm || box === null) return;
      turn += 1;
      if (frame !== 0) parts.unframe(frame);
      frame = 0;
      standStill();
    },
    /** @param {boolean} on */
    show(on) {
      if (on === (box !== null)) return;
      turn += 1;
      if (frame !== 0) parts.unframe(frame);
      frame = 0;
      host.classList.toggle("drv-with-car", on);
      if (!on) {
        drawer?.end();
        drawer = null;
        box?.remove();
        box = null;
        return;
      }
      box = document.createElement("div");
      box.className = "drv-car";
      box.setAttribute("aria-hidden", "true");
      host.append(box);
      if (calm) standStill();
      else void spin(turn);
    },
  };
}
