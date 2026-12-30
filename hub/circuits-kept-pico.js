// @ts-check

/** @typedef {{ pico: any, heard: (event: any) => void, holder: object, rough: Set<string> }} Board */

/** @type {Map<string, Board>} */
const boards = new Map();
const still = { ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 };

/** @param {Board} board */
function bare({ pico, rough }) {
  pico.stop();
  for (const id of rough) pico.roughWires(id, null);
  rough.clear();
  pico.setKit({ keypads: [], lcds: [], sonars: [], servos: [] });
  pico.setGadgets([]);
  pico.setSensors([]);
  pico.setImu(null);
  pico.setMotion(still);
  pico.setAir({ temp: 21, humidity: 45, lux: 150 });
  pico.setStrips([]);
  for (let gpio = 0; gpio < 30; gpio += 1) pico.setInput(gpio, null);
  for (let channel = 0; channel < 3; channel += 1) pico.setAdc(channel, 0);
  pico.setHubReply(0);
  pico.setFiles(null);
}

/**
 * @param {any} engine
 * @param {{ bootrom: Uint8Array, firmware: Uint8Array, emit: (event: any) => void, reportEvery?: number, byteNanos?: number }} options
 */
export function readyPico(engine, options) {
  const { emit, ...how } = options;
  const kind = `${how.reportEvery} ${how.byteNanos}`;
  let board = boards.get(kind);
  if (board === undefined) {
    /** @type {Board} */
    const made = { pico: null, heard: () => {}, holder: {}, rough: new Set() };
    made.pico = engine.createPico({ ...how, emit: (/** @type {any} */ event) => made.heard(event), keepLoaded: 8 });
    boards.set(kind, made);
    board = made;
  } else {
    board.heard = () => {};
    bare(board);
  }
  const { pico, rough } = board;
  const held = board;
  const mine = {};
  held.holder = mine;
  held.heard = emit;
  pico.boot();
  for (let gone = 0; pico.state() !== "ready"; gone += 0.005) {
    if (gone > 5) throw new Error(`the Pico never came to its prompt: ${pico.state()}`);
    pico.advance(0.005);
  }
  /** @type {any} */
  const mineOnly = {};
  for (const name of Object.keys(pico)) {
    mineOnly[name] = (/** @type {any[]} */ ...given) => {
      if (held.holder !== mine) throw new Error(`${name}: this Pico has gone to a later test, so make one of your own`);
      if (name === "roughWires") rough.add(given[0]);
      return pico[name](...given);
    };
  }
  return mineOnly;
}
