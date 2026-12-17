// @ts-check
import assert from "node:assert/strict";
import test from "node:test";

/** @type {{ guardFetch: (scope: { fetch: Function, location: { origin: string } }) => void, whyFailed: (error: unknown, refused?: boolean) => string, policyRefusal: (event: { effectiveDirective?: string, violatedDirective?: string }) => boolean, watchPolicy: (scope: { addEventListener: (type: string, listener: (event: object) => void) => void }) => () => Promise<boolean>, softwareDrawn: (renderer: string) => boolean, gpuSlowMs: number, policyWaitMs: number, sameThumb: (before: Uint8Array | null, next: Uint8Array) => boolean, sameFrameMs: number, followSlots: number }} */
const core = await import(new URL("./src/hands-core.ts", import.meta.url).href);

test("the tracking library can fetch from the hub's own address and nowhere else, so its usage reports to its maker never leave", async () => {
  /** @type {string[]} */
  const asked = [];
  const scope = { location: { origin: "https://hub.home" }, fetch: (/** @type {unknown} */ input) => (asked.push(String(input instanceof Request ? input.url : input)), Promise.resolve("ok")) };
  core.guardFetch(scope);
  assert.equal(await scope.fetch("/dist/hands-wasm/vision_wasm_module_internal.wasm"), "ok");
  assert.equal(await scope.fetch("https://hub.home/hands-model/hand_landmarker.task"), "ok");
  assert.equal(await scope.fetch(new URL("https://hub.home/api/wand/move")), "ok");
  assert.equal(await scope.fetch(new Request("https://hub.home/x")), "ok");
  for (const away of ["https://odml.pa.googleapis.com/v1/log", "http://hub.home/x", "https://hub.home.example/x", "//elsewhere.example/x", "https://hub.home:8443/x", "data:text/plain,x", "blob:https://hub.home/1", new URL("https://storage.googleapis.com/model.task"), new Request("https://elsewhere.example/")]) {
    await assert.rejects(Promise.resolve().then(() => scope.fetch(away)), { name: "TypeError", message: "Only the hub's own address is fetched." }, String(away instanceof Request ? away.url : away));
  }
  assert.deepEqual(asked, ["/dist/hands-wasm/vision_wasm_module_internal.wasm", "https://hub.home/hands-model/hand_landmarker.task", "https://hub.home/api/wand/move", "https://hub.home/x"], "the refused ones never reached the network");
});

test("a tracker that won't start is sorted into refused by the policy, files missing or broken, or this browser", () => {
  assert.equal(core.whyFailed(Object.assign(new Error("x"), { name: "CompileError" })), "missing", "a compile error with no word from the policy is a broken file, not the switch");
  assert.equal(core.whyFailed(Object.assign(new Error("x"), { name: "CompileError" }), true), "blocked", "unless the policy said it refused something");
  assert.equal(core.whyFailed(new Error("anything at all"), true), "blocked");
  assert.equal(core.whyFailed(new Error("Aborted(CompileError: WebAssembly.instantiate(): expected magic word 00 61 73 6d, found 3c 21 64 6f @+0)")), "missing", "a web page where the tracker's file should be");
  assert.equal(core.whyFailed(new Error("Aborted(CompileError: WebAssembly.instantiate(): section (code 10, \"Code\") extends past end of the module (length 1048576, remaining bytes 524288) @+4417)")), "missing", "a cut-short file");
  assert.equal(core.whyFailed(Object.assign(new Error("WebAssembly.Instance(): Import #0 \"a\" \"a\": function import requires a callable"), { name: "LinkError" })), "missing", "a file from another version of the library");
  assert.equal(core.whyFailed(new Error("Aborted(both async and sync fetching of the wasm failed)")), "missing");
  assert.equal(core.whyFailed(new Error("Aborted(CompileError: WebAssembly.instantiate(): Refused to compile or instantiate WebAssembly module because 'unsafe-eval' is not an allowed source of script in the following Content Security Policy directive: \"script-src 'self'\")")), "blocked", "Chrome under the hub's usual policy");
  assert.equal(core.whyFailed(new Error("Wasm code generation disallowed by embedder")), "blocked");
  assert.equal(core.whyFailed(new Error("call to WebAssembly.instantiateStreaming() blocked by CSP")), "blocked", "Firefox");
  assert.equal(core.whyFailed(Object.assign(new Error("https://hub.home/dist/hands-wasm/vision_wasm_module_internal.js not found"), { name: "MissingFile" })), "missing");
  assert.equal(core.whyFailed(new TypeError("Failed to fetch dynamically imported module: https://hub.home/dist/chunk-ABC.js")), "missing");
  assert.equal(core.whyFailed(new Error("Couldn't create a WebGL context")), "failed");
  assert.equal(core.whyFailed("odd"), "failed");
  assert.equal(core.whyFailed(null), "failed");
});

test("a pretend graphics chip is passed over, since drawing on the processor through it is far slower than plain processor work", () => {
  for (const pretend of ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)", "llvmpipe (LLVM 15.0.7, 256 bits)", "Microsoft Basic Render Driver", "Software Rasterizer", "software"]) assert.equal(core.softwareDrawn(pretend), true, pretend);
  for (const real of ["ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)", "Mali-G710", "Apple M2", "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)"]) assert.equal(core.softwareDrawn(real), false, real);
  assert.ok(core.gpuSlowMs >= 100 && core.gpuSlowMs <= 300);
});

test("a refusal is told apart by the policy's own report, which can come a moment after the error", async () => {
  assert.equal(core.policyRefusal({ effectiveDirective: "script-src", violatedDirective: "script-src" }), true);
  assert.equal(core.policyRefusal({ effectiveDirective: "script-src-elem" }), true);
  assert.equal(core.policyRefusal({ violatedDirective: "script-src 'self'" }), true, "older browsers name only the violated rule");
  assert.equal(core.policyRefusal({ effectiveDirective: "connect-src" }), false, "a refused connection isn't the tracker being refused");
  assert.equal(core.policyRefusal({ effectiveDirective: "img-src" }), false);
  assert.equal(core.policyRefusal({}), false);
  /** @type {((event: object) => void)[]} */
  const heard = [];
  /** @type {string[]} */
  const types = [];
  const refused = core.watchPolicy({ addEventListener: (type, listener) => (types.push(type), heard.push(listener)) });
  assert.deepEqual(types, ["securitypolicyviolation"]);
  heard[0]({ effectiveDirective: "connect-src" });
  assert.equal(await refused(), false);
  const asking = refused();
  heard[0]({ effectiveDirective: "script-src" });
  assert.equal(await asking, true, "a report that lands while it waits still counts");
  assert.ok(core.policyWaitMs >= 10 && core.policyWaitMs <= 200);
});

test("the same camera picture handed over twice is looked at once, so a quick machine never feeds the moves a frame that didn't change", () => {
  const thumb = Uint8Array.from({ length: 64 * 36 }, (_, index) => index % 251);
  assert.equal(core.sameThumb(thumb, Uint8Array.from(thumb)), true);
  const moved = Uint8Array.from(thumb);
  moved[1000] += 1;
  assert.equal(core.sameThumb(thumb, moved), false, "one grey level anywhere is a new picture");
  assert.equal(core.sameThumb(null, thumb), false, "the first picture is always new");
  assert.equal(core.sameThumb(thumb, thumb.subarray(0, 100)), false);
  assert.ok(core.sameFrameMs > 1000 / 60 && core.sameFrameMs < 1000 / 15, "and only within about one camera frame, so a perfectly still picture still flows");
});

test("each of the two hands it can follow has its own tracker, made at the start so nothing is built while a hand is being followed", () => {
  assert.equal(core.followSlots, 2);
});
