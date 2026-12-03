(function (bindingName, fast) {
  const send = globalThis[bindingName];
  if (typeof send !== "function") return;
  try {
    delete globalThis[bindingName];
  } catch {}
  const stringify = JSON.stringify;
  const origin = String(location.href).slice(0, 200);
  let rafCount = 0;
  const report = (kind, detail) => {
    try {
      send(stringify({ kind, detail: String(detail).slice(0, 300), where: origin }));
    } catch {}
  };
  const wrapGetter = (target, prop, kind) => {
    let owner = target;
    let descriptor;
    while (owner && !(descriptor = Object.getOwnPropertyDescriptor(owner, prop))) owner = Object.getPrototypeOf(owner);
    if (!descriptor || !descriptor.configurable) return;
    const getter = descriptor.get;
    const setter = descriptor.set;
    const value = descriptor.value;
    Object.defineProperty(owner, prop, {
      configurable: true,
      enumerable: descriptor.enumerable,
      get() {
        report(kind, prop);
        return getter ? getter.call(this) : value;
      },
      set(next) {
        report(kind, prop);
        if (setter) return setter.call(this, next);
      },
    });
  };
  const wrapCall = (target, prop, kind) => {
    if (!target) return;
    const original = target[prop];
    if (typeof original !== "function") return;
    const wrapped = new Proxy(original, {
      apply(fn, self, args) {
        report(kind, `${prop}(${args.length ? String(args[0]).slice(0, 120) : ""})`);
        return Reflect.apply(fn, self, args);
      },
      construct(fn, args, newTarget) {
        report(kind, `new ${prop}(${args.length ? String(args[0]).slice(0, 120) : ""})`);
        return Reflect.construct(fn, args, newTarget);
      },
    });
    try {
      Object.defineProperty(target, prop, { configurable: true, writable: true, value: wrapped });
    } catch {}
  };
  for (const prop of ["localStorage", "sessionStorage", "indexedDB", "caches", "cookieStore"]) wrapGetter(globalThis, prop, "storage");
  if (typeof Document !== "undefined") wrapGetter(Document.prototype, "cookie", "storage");
  if (typeof Navigator !== "undefined") {
    for (const prop of ["serviceWorker", "geolocation", "mediaDevices", "credentials", "clipboard", "storage", "bluetooth", "usb", "serial", "hid", "locks"]) wrapGetter(Navigator.prototype, prop, "outside");
    wrapCall(Navigator.prototype, "sendBeacon", "network");
    wrapCall(Navigator.prototype, "share", "outside");
    wrapCall(Navigator.prototype, "vibrate", "outside");
  }
  for (const prop of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "WebTransport"]) wrapCall(globalThis, prop, "network");
  for (const prop of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel"]) wrapCall(globalThis, prop, "network");
  for (const prop of ["open", "showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) wrapCall(globalThis, prop, "window");
  for (const prop of ["alert", "confirm", "prompt", "print"]) wrapCall(globalThis, prop, "dialog");
  for (const prop of ["Worker", "SharedWorker", "BroadcastChannel", "Notification", "PaymentRequest"]) wrapCall(globalThis, prop, "outside");
  for (const prop of ["AudioContext", "webkitAudioContext", "OfflineAudioContext", "Audio"]) wrapCall(globalThis, prop, "media");
  if (typeof HTMLMediaElement !== "undefined") wrapCall(HTMLMediaElement.prototype, "play", "media");
  if (typeof Document !== "undefined") {
    wrapCall(Document.prototype, "requestStorageAccess", "storage");
    wrapCall(Document.prototype, "hasStorageAccess", "storage");
  }
  if (typeof Element !== "undefined") {
    wrapCall(Element.prototype, "requestFullscreen", "outside");
    wrapCall(Element.prototype, "requestPointerLock", "outside");
  }
  if (typeof Document !== "undefined") {
    Document.prototype.createElement = new Proxy(Document.prototype.createElement, {
      apply(fn, self, args) {
        if (/^\s*(?:iframe|frame|frameset|object|embed|portal|base|form|link|meta|fencedframe)\s*$/i.test(String(args[0]))) report("outside", `made a <${String(args[0]).trim().toLowerCase()}>`);
        return Reflect.apply(fn, self, args);
      },
    });
  }
  if (typeof HTMLCanvasElement !== "undefined") {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(fn, self, args) {
        if (/webgl|webgpu|bitmaprenderer/i.test(String(args[0]))) report("webgl", String(args[0]));
        return Reflect.apply(fn, self, args);
      },
    });
  }
  if (typeof requestAnimationFrame === "function") {
    const fastStamp = fast > 1 ? performance.now() : 0;
    globalThis.requestAnimationFrame = new Proxy(requestAnimationFrame, {
      apply(fn, self, args) {
        rafCount += 1;
        if (fast > 1 && typeof args[0] === "function") {
          const callback = args[0];
          args[0] = (stamp) => callback(fastStamp + (stamp - fastStamp) * fast);
        }
        return Reflect.apply(fn, self, args);
      },
    });
    setInterval(() => {
      if (rafCount > 0) report("raf", rafCount);
      rafCount = 0;
    }, 1000);
  }
  for (const name of ["setTimeout", "setInterval"]) {
    const original = globalThis[name];
    if (typeof original !== "function") continue;
    globalThis[name] = new Proxy(original, {
      apply(fn, self, args) {
        if (Number(args[1]) > 4000) report("delayed", `${name} ${Math.round(Number(args[1]))} ms`);
        if (fast > 1 && args.length > 1) args[1] = Math.max(0, Number(args[1]) / fast || 0);
        return Reflect.apply(fn, self, args);
      },
    });
  }
  if (fast > 1) {
    const realNow = Date.now;
    const started = realNow();
    const fakeNow = () => started + (realNow() - started) * fast;
    const RealDate = Date;
    const perfNow = performance.now.bind(performance);
    const perfStart = perfNow();
    globalThis.Date = new Proxy(RealDate, {
      construct(target, args, newTarget) {
        return args.length ? Reflect.construct(target, args, newTarget) : Reflect.construct(target, [fakeNow()], newTarget);
      },
      apply(target, self, args) {
        return new RealDate(fakeNow()).toString();
      },
      get(target, prop, receiver) {
        if (prop === "now") return fakeNow;
        return Reflect.get(target, prop, receiver);
      },
    });
    Performance.prototype.now = function () {
      return perfStart + (perfNow() - perfStart) * fast;
    };
  }
  try {
    Object.defineProperty(globalThis, "__wallGuardReport", { value: (name) => report("blocked", `tried ${name}`), configurable: false, writable: false, enumerable: false });
  } catch {}
  try {
    Object.defineProperty(globalThis, bindingName + "trip", { value: (name) => report("network", `tried ${name}`), configurable: false, writable: false, enumerable: false });
  } catch {}
  addEventListener(
    "securitypolicyviolation",
    (event) => report("csp", `${event.effectiveDirective} ${event.blockedURI}`),
    true,
  );
})("__BINDING__", Number("__FAST__"));
